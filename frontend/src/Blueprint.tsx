export default function Blueprint({kind}:{kind:"detect"|"route"|"box"}) {
  return <svg className="blueprint" aria-hidden="true" viewBox="0 0 170 120" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
    <defs>
      <pattern id={kind+"grid"} patternUnits="userSpaceOnUse" width="10" height="10"><circle cx="5" cy="5" r=".75" stroke="none" fill="currentColor" opacity=".35"/></pattern>
    </defs>
    <rect width="170" height="120" fill={"url(#"+kind+"grid)"} stroke="none"/>
    {kind==="detect" ? <>
      {[0,1,2].map(i=><g key={i} transform={`translate(${i*12-11} ${-i*8+7}) skewY(9)`}>
        <rect x="34" y="18" width="91" height="65" rx="6" fill="var(--surface)" strokeOpacity={.32+i*.27}/>
        {i===2&&<>
          <rect x="34" y="18" width="91" height="65" rx="6" fill="currentColor" opacity=".07"/>
          <path d="M45 39v-9h10m49 0h10v9m0 21v10h-10m-49 0h-10V60"/>
          <path d="M73 39v22l18-11Z" fill="currentColor"/>
        </>}
      </g>)}
    </> : kind==="route" ? <>
      {[0,1,2,3,4,5].map(i=><path key={i} d={`M10 ${88-i*8}q30 -8 43 2t35 -12t32 -8t43 -23`} opacity=".15"/>)}
      <path d="M22 91C78 90 21 17 82 39S105 104 146 24" strokeWidth="2" strokeDasharray="4 3"/>
      <g fill="var(--surface)" strokeWidth="2">{[[22,91],[82,39],[146,24]].map(([cx,cy])=><circle key={cx} cx={cx} cy={cy} r="4.8"/>)}</g>
      <path d="m111 54 4 22 5-10 10-4Z" fill="currentColor"/>
    </> : <>
      <path d="m85 8 58 27v54l-58 25-58-25V35Z" strokeDasharray="3 4" opacity=".5"/>
      <path d="m85 19 44 21-44 21-44-21Z" fill="currentColor" fillOpacity=".04"/>
      <path d="M41 40v42l44 21V61Z" fill="currentColor" fillOpacity=".1"/>
      <path d="M85 61v42l44-21V40Z" fill="currentColor" fillOpacity=".19"/>
      <path d="m58 32 44 21v14l10-5V48L68 27" fill="currentColor" fillOpacity=".17"/>
      <path d="m48 68 17 8m-17-3 11 5M27 23v12l11 5m105-17v12l-11 5M27 77v12l11 5m105-17v12l-11 5" strokeWidth="2"/>
    </>}
  </svg>
}
