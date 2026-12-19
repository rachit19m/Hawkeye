"""Independent local notebook interface within the Hawkeye repository."""
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from research_sessions import create_router
from research_projects import project_router
from research_reports import report_router
from research_datasets import dataset_router
from research_accounts import install_accounts

def create_app(root: Path):
    app = FastAPI(title="Hawkeye Research Notebook", docs_url=None, redoc_url=None, openapi_url=None)
    current = install_accounts(app, root)
    pages = {"/":"research_notebook.html","/projects":"research_projects.html","/reports":"research_reports.html","/datasets":"research_datasets.html"}

    @app.middleware("http")
    async def access(request: Request, call_next):
        path = request.url.path
        if request.method not in ("GET","HEAD","OPTIONS"):
            origin = request.headers.get("origin")
            if origin and origin != str(request.base_url).rstrip("/"):
                return JSONResponse({"detail":"Cross-origin request rejected"},403)
        if path == "/login" or path in ("/account/register","/account/login","/account/logout"):
            return await call_next(request)
        user = current(request)
        if not user:
            if path in pages:
                return RedirectResponse("/login",303)
            return JSONResponse({"detail":"Login required"},401)
        if path.startswith(("/research-sessions","/research-projects","/research-reports","/research-datasets")):
            workspace = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
            db = root / (user + ".sqlite3")
            for factory in (create_router,project_router,report_router,dataset_router):
                workspace.include_router(factory(db))
            # Dispatch using a mounted ASGI app via the request scope.
            from starlette.responses import StreamingResponse
            import asyncio
            queue = asyncio.Queue()
            async def send(message):
                await queue.put(message)
            task = asyncio.create_task(workspace(request.scope, request.receive, send))
            try:
                start = await queue.get()
                async def body():
                    try:
                        while True:
                            message = await queue.get()
                            yield message.get("body",b"")
                            if not message.get("more_body",False):
                                break
                    finally:
                        await task
                response = StreamingResponse(body(),status_code=start["status"])
                response.raw_headers = start["headers"]
                return response
            except BaseException:
                task.cancel()
                raise
        return await call_next(request)

    @app.get("/login")
    def login_page():
        return FileResponse(Path(__file__).with_name("research_login.html"),media_type="text/html")

    def page(filename):
        def serve():
            return FileResponse(Path(__file__).with_name(filename),media_type="text/html")
        return serve
    for path, filename in pages.items():
        app.add_api_route(path,page(filename),methods=["GET"],include_in_schema=False)
    return app

app = create_app(Path.home() / ".hawkeye-research-accounts")
