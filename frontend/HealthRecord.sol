// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

contract HealthCareRecord{
    struct Patient{
        string patient_name;
        string patient_id;
        address wallet_address;
        bool is_registered;
    } 
    mapping(string => Patient) private patients;

    struct Doctor{
        string doctor_name;
        string doctor_id;
        address wallet_address;
        bool is_registered;
    }
    mapping(string => Doctor) private doctors;
    mapping(address => bool) private registeredDoctors;
    struct MedicalRecord {
        string record_id;
        string patient_id;
        string doctor_id;
        bytes32 record_hash;
        uint256 timestamp;
        bool exists;
    }
    mapping(string => MedicalRecord) private medicalRecords;
// for register a patient
    function registerPatient(string memory patientId,string memory name) public{
        require(!patients[patientId].is_registered, "Patient already registered");
        patients[patientId]=Patient(name,patientId,msg.sender,true);
        emit PatientRegistered(msg.sender, patientId);
    }
// for register a doctor
    function registerDoctor(string memory doctorId,string memory name) public{
        require(!doctors[doctorId].is_registered,"Doctor already registered");
        doctors[doctorId]=Doctor(name,doctorId,msg.sender,true);
        registeredDoctors[msg.sender] = true;
        emit DoctorRegistered(msg.sender, doctorId);
    }
//for getting patient
    function getPatient(string memory patientId) public view returns(Patient memory){
        require(patients[patientId].is_registered,"Patient not registered");
        return patients[patientId];
    }
//adding MedicalRecord
    function addMedicalRecord(string memory recordId,string memory patientId,string memory doctorId,bytes32 recordHash)public{
        require(!medicalRecords[recordId].exists,"Record already exists");
        require(doctors[doctorId].is_registered,"Doctor does not exist");
        require(patients[patientId].is_registered,"Patient does not exist");
        medicalRecords[recordId]=MedicalRecord(recordId,patientId,doctorId,recordHash,block.timestamp,true);//block.timestamp for getting timestammp of that block
        emit MedicalRecordAdded(recordId, patientId, doctorId);
    }
//get Record Hash
    function getRecordHash(string memory recordId) public view returns(bytes32){
        require(medicalRecords[recordId].exists,"Record not found");
        return medicalRecords[recordId].record_hash;
    }
//request access
    struct AccessRequest{
        address doctorAddress;
        string patientId;
        bool exists;
        bool approved;
    }
    mapping(string => mapping(address => AccessRequest)) private accessRequests;
    
    function requestAccess(string memory patientId) public{
        require(patients[patientId].is_registered,"Patient does not exist");
        require(registeredDoctors[msg.sender],"Only registered doctors can request access");
        require(patients[patientId].wallet_address != msg.sender,"Patient cannot request access to their own record");
        require(!accessRequests[patientId][msg.sender].exists,"Access request already exists");
        accessRequests[patientId][msg.sender]=AccessRequest(msg.sender,patientId,true,false);
        emit AccessRequested(msg.sender, patientId);
    }
//grant access
    function grantAccess(string memory patientId, address doctorAddress) public{
        require(patients[patientId].is_registered,"Patient does not exist");
        require(patients[patientId].wallet_address==msg.sender,"Only patient can grant access");
        require(accessRequests[patientId][doctorAddress].exists,"Access request does not exist");
        accessRequests[patientId][doctorAddress].approved=true;
        emit AccessGranted(doctorAddress, patientId);
    }
//revoke access
    function revokeAccess(string memory patientId, address doctorAddress) public{
        require(patients[patientId].is_registered,"Patient does not exist");
        require(patients[patientId].wallet_address==msg.sender,"Only patient can grant access");
        require(accessRequests[patientId][doctorAddress].exists,"Access request does not exist");
        require(accessRequests[patientId][doctorAddress].approved,"Access request is not approved");
        accessRequests[patientId][doctorAddress].approved=false;
    }
    function checkAccess(string memory patientId,address doctorAddress) public view returns(bool){
        require(patients[patientId].is_registered,"Patient does not exist");
        require(registeredDoctors[doctorAddress],"Doctor not registered");
        return accessRequests[patientId][doctorAddress].approved;
    }


    //Events
    event DoctorRegistered(address doctorAddress,string doctorId);
    event PatientRegistered(address patientAddress,string patientId);
    event MedicalRecordAdded(string recordId,string patientId,string doctorId);
    event AccessRequested(address doctorAddress,string patientId);
    event AccessGranted(address doctorAddress,string patientId);
    event AccessRevoked(address doctorAddress,string patientId);
}