from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Form
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient # type: ignore
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timedelta, timezone
from jose import JWTError, jwt # type: ignore
from passlib.context import CryptContext # type: ignore
import bcrypt # type: ignore
import asyncio # type: ignore
import aiofiles # type: ignore
import socketio # type: ignore
import google.generativeai as genai

# File processing imports
import PyPDF2 # type: ignore
from docx import Document # type: ignore
import io

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# JWT Configuration
SECRET_KEY = os.environ.get('JWT_SECRET_KEY', 'healthrank-secret-key-change-in-production')
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

# Password hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer()

# Create the main app without a prefix
app = FastAPI(title="HealthRank AI Triage System")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Gemini AI Client
GEMINI_API_KEY = os.environ.get('GEMINI_API_KEY')
# Configure Gemini
genai.configure(api_key=GEMINI_API_KEY)
model = genai.GenerativeModel("gemini-2.0-flash")

# Socket.IO setup
sio = socketio.AsyncServer(
    async_mode='asgi',
    cors_allowed_origins=["http://localhost:3000"],
    cors_credentials=True
)
socket_app = socketio.ASGIApp(sio, app)

# File upload directory
UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)

# ===================== MODELS =====================

class UserType(str):
    PATIENT = "patient"
    DOCTOR = "doctor"
    ADMIN = "admin"

class TriageLevel(str):
    CRITICAL = "Critical"
    ABNORMAL = "Abnormal" 
    MODERATE = "Moderate"
    STABLE = "Stable"
    NORMAL = "Normal"

class HealthInfo(BaseModel):
    age: Optional[int] = None
    date_of_birth: Optional[str] = None
    gender: Optional[str] = None
    blood_type: Optional[str] = None
    chronic_conditions: List[str] = []
    current_medications: Optional[str] = None
    drug_allergies: Optional[str] = None
    food_allergies: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    preferred_hospital: Optional[str] = None
    insurance_provider: Optional[str] = None
    policy_number: Optional[str] = None

class DoctorInfo(BaseModel):
    license_number: Optional[str] = None
    specialization: List[str] = []
    experience: Optional[int] = None
    consultation_fee: Optional[float] = None
    hospital_affiliation: Optional[str] = None
    location: Optional[str] = None
    availability: Optional[Dict[str, Any]] = None

class UserBase(BaseModel):
    email: EmailStr
    name: str
    phone: str
    user_type: str

class UserCreate(UserBase):
    password: str
    health_info: Optional[HealthInfo] = None
    doctor_info: Optional[DoctorInfo] = None

class User(UserBase):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    is_verified: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class Token(BaseModel):
    access_token: str
    token_type: str
    user_type: str
    user_id: str

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class FileUpload(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    patient_id: str
    filename: str
    original_filename: str
    file_path: str
    content: str
    file_type: str
    upload_date: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    ai_analysis: Optional[Dict[str, Any]] = None

class TriageResult(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    file_id: str
    patient_id: str
    triage_level: str
    confidence: float
    explanation: str
    recommendations: List[str]
    processed_date: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ChatMessage(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    sender_id: str
    receiver_id: str
    message: str
    message_type: str  # "user" or "ai" or "doctor"
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    chat_type: str  # "doctor_patient" or "ai_health"

class PatientSummary(BaseModel):
    patient_id: str
    total_reports: int
    critical_reports: int
    last_report_date: Optional[datetime] = None
    chronic_conditions: List[str] = []
    risk_level: str
    ai_summary: str
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

# ===================== UTILITIES =====================

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> dict:
    credentials_exception = HTTPException(
        status_code=401,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        token = credentials.credentials
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    
    user = await db.users.find_one({"id": user_id})
    if user is None:
        raise credentials_exception
    return user

async def extract_text_from_file(file: UploadFile) -> str:
    """Extract text from various file formats"""
    try:
        content = await file.read()
        file_extension = Path(file.filename).suffix.lower()
        
        if file_extension == '.txt':
            return content.decode('utf-8')
        
        elif file_extension == '.pdf':
            pdf_reader = PyPDF2.PdfReader(io.BytesIO(content))
            text = ""
            for page in pdf_reader.pages:
                text += page.extract_text() + "\n"
            return text
        
        elif file_extension in ['.docx', '.doc']:
            if file_extension == '.docx':
                doc = Document(io.BytesIO(content))
                text = ""
                for paragraph in doc.paragraphs:
                    text += paragraph.text + "\n"
                return text
            else:
                # For .doc files, return a message asking for .docx format
                return "Please convert your .doc file to .docx format for better text extraction."
        
        else:
            raise HTTPException(status_code=400, detail=f"Unsupported file format: {file_extension}")
            
    except Exception as e:
        logger.error(f"Text extraction error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to extract text from file")

async def analyze_medical_report_with_ai(content: str) -> Dict[str, Any]:
    """Analyze medical report using Gemini AI"""
    try:
        # Initialize Gemini chat
        system_message = "You are a medical AI assistant specialized in triage analysis. Analyze medical reports and classify them into triage levels: Critical, Abnormal, Moderate, Stable, or Normal. Provide clear explanations in layman terms."
        
        # Create analysis prompt
        prompt = f"""
        {system_message}

        Please analyze this medical report and provide a triage assessment:

        Medical Report Content:
        {content}

        Please provide your response in the following JSON format:
        {{
            "triage_level": "Critical|Abnormal|Moderate|Stable|Normal",
            "confidence": 0.85,
            "explanation": "Simple explanation in layman terms of what this means",
            "recommendations": ["list", "of", "recommended", "actions"],
            "key_findings": ["important", "findings", "from", "report"]
        }}

        Triage Level Guidelines:
        - Critical: Life-threatening conditions requiring immediate attention
        - Abnormal: Urgent care needed within 2-4 hours
        - Moderate: Should be seen today
        - Stable: Routine appointment within a week
        - Normal: No immediate medical attention required
        """
        
        output = model.generate_content(prompt)
        response = output.text
        
        # Parse the AI response
        import json
        try:
            # Try to extract JSON from the response
            response_text = str(response)
            json_start = response_text.find('{')
            json_end = response_text.rfind('}') + 1
            if json_start >= 0 and json_end > json_start:
                json_str = response_text[json_start:json_end]
                analysis = json.loads(json_str)
            else:
                # Fallback if JSON parsing fails
                analysis = {
                    "triage_level": "Moderate",
                    "confidence": 0.7,
                    "explanation": "AI analysis completed. Please consult with a healthcare professional for detailed interpretation.",
                    "recommendations": ["Consult with healthcare provider", "Follow up if symptoms persist"],
                    "key_findings": ["Report analyzed"]
                }
        except json.JSONDecodeError:
            # Fallback response
            analysis = {
                "triage_level": "Moderate",
                "confidence": 0.7,
                "explanation": "AI analysis completed. Please consult with a healthcare professional for detailed interpretation.",
                "recommendations": ["Consult with healthcare provider", "Follow up if symptoms persist"],
                "key_findings": ["Report analyzed"]
            }
        
        return analysis
        
    except Exception as e:
        logger.error(f"AI analysis error: {str(e)}")
        return {
            "triage_level": "Moderate",
            "confidence": 0.5,
            "explanation": "Unable to perform AI analysis at this time. Please consult with a healthcare professional.",
            "recommendations": ["Consult with healthcare provider"],
            "key_findings": ["Analysis pending"]
        }

async def generate_health_summary_with_ai(patient_id: str) -> Dict[str, Any]:
    """Generate AI health summary based on patient's history"""
    try:
        # Get patient's reports and health info
        reports = await db.file_uploads.find({"patient_id": patient_id}).to_list(100)
        triage_results = await db.triage_results.find({"patient_id": patient_id}).to_list(100)
        patient = await db.users.find_one({"id": patient_id})
        health_info = await db.health_info.find_one({"user_id": patient_id})
        
        # Prepare data for AI analysis
        medical_history = []
        for report in reports:
            if report.get('ai_analysis'):
                medical_history.append({
                    "date": report['upload_date'].strftime("%Y-%m-%d"),
                    "filename": report['original_filename'],
                    "analysis": report['ai_analysis']
                })
        
        chronic_conditions = health_info.get('chronic_conditions', []) if health_info else []
        
        # Initialize Gemini chat
        system_message = "You are a medical AI assistant specialized in creating comprehensive health summaries based on patient medical history."
        
        prompt = f"""
        {system_message}
        Create a comprehensive health summary for this patient based on their medical history:

        Patient Information:
        - Name: {patient.get('name', 'Unknown') if patient else 'Unknown'}
        - Chronic Conditions: {', '.join(chronic_conditions) if chronic_conditions else 'None reported'}
        
        Medical Reports History:
        {medical_history}

        Please provide a summary in the following JSON format:
        {{
            "overall_health_status": "Excellent|Good|Moderate|Poor|Critical",
            "risk_level": "Low|Medium|High|Critical",
            "key_patterns": ["pattern1", "pattern2"],
            "recommendations": ["recommendation1", "recommendation2"],
            "summary": "Comprehensive health summary in layman terms",
            "alerts": ["any urgent concerns"]
        }}
        """
        
        output = model.generate_content(prompt)
        response = output.text
        
        # Parse the AI response
        import json
        try:
            response_text = str(response)
            json_start = response_text.find('{')
            json_end = response_text.rfind('}') + 1
            if json_start >= 0 and json_end > json_start:
                json_str = response_text[json_start:json_end]
                summary = json.loads(json_str)
            else:
                summary = {
                    "overall_health_status": "Good",
                    "risk_level": "Low",
                    "key_patterns": ["Regular health monitoring"],
                    "recommendations": ["Continue regular check-ups"],
                    "summary": "Health summary will be updated as more reports are uploaded.",
                    "alerts": []
                }
        except json.JSONDecodeError:
            summary = {
                "overall_health_status": "Good",
                "risk_level": "Low",
                "key_patterns": ["Regular health monitoring"],
                "recommendations": ["Continue regular check-ups"],
                "summary": "Health summary will be updated as more reports are uploaded.",
                "alerts": []
            }
        
        return summary
        
    except Exception as e:
        logger.error(f"Health summary generation error: {str(e)}")
        return {
            "overall_health_status": "Good",
            "risk_level": "Low",
            "key_patterns": [],
            "recommendations": ["Regular health monitoring"],
            "summary": "Health summary will be generated after uploading medical reports.",
            "alerts": []
        }

# ===================== SOCKET.IO EVENTS =====================

# Helper to build a canonical room id for two participants
def _chat_room_for(a: str, b: str) -> str:
    try:
        return "_".join(sorted([a, b]))
    except Exception:
        return f"{a}_{b}"

@sio.event
async def connect(sid, environ, auth):
    print("Client connected:", sid)


@sio.event
async def disconnect(sid):
    print(f"Client disconnected: {sid}")

@sio.event
async def join_chat(sid, data):
    """Join a chat room"""
    room = data.get('room')
    user_id = data.get('user_id')
    # Ensure we always join the canonical room id if two ids are provided
    if data.get('participant_a') and data.get('participant_b'):
        room = _chat_room_for(data['participant_a'], data['participant_b'])
    await sio.enter_room(sid, room)
    print(f"User {user_id} joined room: {room}")

@sio.event
async def send_message(sid, data):
    """Handle sending messages"""
    try:
        message = ChatMessage(**data)
        
        # Save message to database
        await db.chat_messages.insert_one(message.dict())
        
        # Emit message to room
        room = _chat_room_for(message.sender_id, message.receiver_id)
        await sio.emit('receive_message', message.dict(), room=room)
        
    except Exception as e:
        logger.error(f"Message sending error: {str(e)}")

@sio.event
async def ai_chat(sid, data):
    """Handle AI health chat"""
    try:
        user_id = data.get('user_id')
        message = data.get('message')
        
        # Get user's health context
        health_info = await db.health_info.find_one({"user_id": user_id})
        recent_reports = await db.triage_results.find(
            {"patient_id": user_id}
        ).sort("processed_date", -1).limit(3).to_list(3)

        # Build system-style context
        system_message = f"""
        You are a helpful medical AI assistant.
        Answer health-related questions based on the user's medical context.
        Always recommend consulting healthcare professionals for serious concerns.

        User's health info: {health_info}
        Recent reports: {recent_reports}
        """

        # Build full prompt
        prompt = f"{system_message}\n\nUser: {message}"

        # Run Gemini call in a thread so it doesn’t block async loop
        def run_gemini_call():
            model = genai.GenerativeModel("gemini-2.0-flash")
            response = model.generate_content(prompt)
            return response.text
        
        ai_response = await asyncio.to_thread(run_gemini_call)

        # Save both messages
        user_msg = ChatMessage(
            sender_id=user_id,
            receiver_id="ai",
            message=message,
            message_type="user",
            chat_type="ai_health"
        )
        
        ai_msg = ChatMessage(
            sender_id="ai",
            receiver_id=user_id,
            message=ai_response,
            message_type="ai",
            chat_type="ai_health"
        )
        
        await db.chat_messages.insert_one(user_msg.dict())
        await db.chat_messages.insert_one(ai_msg.dict())
        
        # Send AI response
        await sio.emit('ai_response', {
            'message': ai_response,
            'timestamp': ai_msg.timestamp.isoformat()
        }, room=sid)
        
    except Exception as e:
        logger.error(f"AI chat error: {str(e)}")
        await sio.emit('ai_response', {
            'message': "I'm sorry, I'm having trouble processing your request right now. Please try again later.",
            'timestamp': datetime.now(timezone.utc).isoformat()
        }, room=sid)

# ===================== AUTHENTICATION ROUTES =====================

@api_router.post("/auth/register", response_model=User)
async def register(user_data: UserCreate):
    # Check if user already exists
    existing_user = await db.users.find_one({"email": user_data.email})
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # Hash password
    hashed_password = hash_password(user_data.password)
    
    # Create user
    user_dict = user_data.dict()
    user_dict.pop('password')
    health_info = user_dict.pop('health_info', None)
    doctor_info = user_dict.pop('doctor_info', None)
    
    user_obj = User(**user_dict)
    
    # Insert user with hashed password
    user_doc = user_obj.dict()
    user_doc['hashed_password'] = hashed_password
    await db.users.insert_one(user_doc)
    
    # Save health information for patients
    if user_data.user_type == UserType.PATIENT and health_info:
        health_doc = health_info.dict() if hasattr(health_info, 'dict') else health_info
        health_doc['user_id'] = user_obj.id
        await db.health_info.insert_one(health_doc)
    
    # Save doctor information
    if user_data.user_type == UserType.DOCTOR and doctor_info:
        doctor_doc = doctor_info.dict() if hasattr(doctor_info, 'dict') else doctor_info
        doctor_doc['user_id'] = user_obj.id
        await db.doctor_info.insert_one(doctor_doc)
    
    return user_obj

@api_router.post("/auth/login", response_model=Token)
async def login(login_data: LoginRequest):
    user = await db.users.find_one({"email": login_data.email})
    if not user or not verify_password(login_data.password, user["hashed_password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user["id"], "user_type": user["user_type"]},
        expires_delta=access_token_expires
    )
    
    return Token(
        access_token=access_token,
        token_type="bearer",
        user_type=user["user_type"],
        user_id=user["id"]
    )

# ===================== PATIENT ROUTES =====================

@api_router.get("/patients/profile")
async def get_patient_profile(current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Get user basic info
    user_info = {
        "id": current_user["id"],
        "name": current_user["name"],
        "email": current_user["email"],
        "phone": current_user["phone"]
    }
    
    # Get health information
    health_info = await db.health_info.find_one({"user_id": current_user["id"]})
    if health_info:
        health_info.pop('_id', None)
        user_info['health_info'] = health_info
    
    return user_info

@api_router.post("/patients/files/upload")
async def upload_medical_file(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user)
):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Validate file type
    allowed_extensions = {'.pdf', '.docx', '.doc', '.txt'}
    file_extension = Path(file.filename).suffix.lower()
    if file_extension not in allowed_extensions:
        raise HTTPException(
            status_code=400, 
            detail=f"Unsupported file type. Allowed: {', '.join(allowed_extensions)}"
        )
    
    # Extract text from file
    extracted_text = await extract_text_from_file(file)
    
    # Save file
    file_id = str(uuid.uuid4())
    file_path = UPLOAD_DIR / f"{file_id}_{file.filename}"
    
    async with aiofiles.open(file_path, 'wb') as f:
        content = await file.read()
        await f.write(content)
    
    # Create file upload record
    file_upload = FileUpload(
        patient_id=current_user["id"],
        filename=f"{file_id}_{file.filename}",
        original_filename=file.filename,
        file_path=str(file_path),
        content=extracted_text,
        file_type=file_extension
    )
    
    # Analyze with AI
    ai_analysis = await analyze_medical_report_with_ai(extracted_text)
    file_upload.ai_analysis = ai_analysis
    
    # Insert file record
    await db.file_uploads.insert_one(file_upload.dict())
    
    # Create triage result
    triage_result = TriageResult(
        file_id=file_upload.id,
        patient_id=current_user["id"],
        triage_level=ai_analysis["triage_level"],
        confidence=ai_analysis["confidence"],
        explanation=ai_analysis["explanation"],
        recommendations=ai_analysis["recommendations"]
    )
    
    await db.triage_results.insert_one(triage_result.dict())
    
    # Update health summary (async)
    asyncio.create_task(update_patient_health_summary(current_user["id"]))
    
    return {
        "file_id": file_upload.id,
        "triage_result": triage_result.dict(),
        "extracted_text": extracted_text[:500] + "..." if len(extracted_text) > 500 else extracted_text
    }

@api_router.get("/patients/files")
async def get_patient_files(current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")
    
    files = await db.file_uploads.find(
        {"patient_id": current_user["id"]}
    ).sort("upload_date", -1).to_list(100)
    
    # Remove MongoDB ObjectId before returning
    for file in files:
        file.pop('_id', None)
    
    return files

@api_router.get("/patients/files/{file_id}/download")
async def download_file(file_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")
    
    file_record = await db.file_uploads.find_one({
        "id": file_id,
        "patient_id": current_user["id"]
    })
    
    if not file_record:
        raise HTTPException(status_code=404, detail="File not found")
    
    file_path = Path(file_record["file_path"])
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")
    
    from fastapi.responses import FileResponse
    return FileResponse(
        path=file_path,
        filename=file_record["original_filename"],
        media_type='application/octet-stream'
    )

@api_router.get("/patients/triage-history")
async def get_triage_history(current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")
    
    triage_results = await db.triage_results.find(
        {"patient_id": current_user["id"]}
    ).sort("processed_date", -1).to_list(100)
    
    # Remove MongoDB ObjectId before returning
    for result in triage_results:
        result.pop('_id', None)
    
    return triage_results

@api_router.get("/patients/health-summary")
async def get_health_summary(current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Get or generate health summary
    summary = await db.patient_summaries.find_one({"patient_id": current_user["id"]})
    
    if not summary:
        # Generate new summary
        ai_summary = await generate_health_summary_with_ai(current_user["id"])
        
        # Get additional stats
        total_reports = await db.file_uploads.count_documents({"patient_id": current_user["id"]})
        critical_reports = await db.triage_results.count_documents({
            "patient_id": current_user["id"],
            "triage_level": "Critical"
        })
        
        last_report = await db.file_uploads.find_one(
            {"patient_id": current_user["id"]},
            sort=[("upload_date", -1)]
        )
        
        health_info = await db.health_info.find_one({"user_id": current_user["id"]})
        chronic_conditions = health_info.get('chronic_conditions', []) if health_info else []
        
        summary_doc = PatientSummary(
            patient_id=current_user["id"],
            total_reports=total_reports,
            critical_reports=critical_reports,
            last_report_date=last_report['upload_date'] if last_report else None,
            chronic_conditions=chronic_conditions,
            risk_level=ai_summary.get('risk_level', 'Low'),
            ai_summary=ai_summary.get('summary', 'Health summary will be generated after uploading reports.')
        )
        
        await db.patient_summaries.insert_one(summary_doc.dict())
        summary = summary_doc.dict()
    
    summary.pop('_id', None)
    return summary

@api_router.get("/patients/doctors/recommendations")
async def get_doctor_recommendations(current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Get patient's recent triage results to understand condition
    recent_triage = await db.triage_results.find(
        {"patient_id": current_user["id"]}
    ).sort("processed_date", -1).limit(1).to_list(1)
    
    # Get patient's health info
    health_info = await db.health_info.find_one({"user_id": current_user["id"]})
    patient_location = health_info.get('preferred_hospital') if health_info else None
    
    # Determine required specialization based on triage results
    required_specializations = []
    if recent_triage:
        triage_level = recent_triage[0].get('triage_level')
        explanation = recent_triage[0].get('explanation', '').lower()
        
        if 'heart' in explanation or 'cardiac' in explanation:
            required_specializations.append('Cardiology')
        if 'lung' in explanation or 'breathing' in explanation:
            required_specializations.append('Pulmonology')
        if triage_level == 'Critical':
            required_specializations.append('Emergency Medicine')
    
    # Get matching doctors
    match_criteria = {"user_type": "doctor"}
    
    doctors = await db.users.find(match_criteria).to_list(50)
    recommendations = []
    
    for doctor in doctors:
        doctor.pop('_id', None)
        doctor.pop('hashed_password', None)
        
        # Get doctor info
        doctor_info = await db.doctor_info.find_one({"user_id": doctor["id"]})
        if doctor_info:
            doctor_info.pop('_id', None)
            doctor['doctor_info'] = doctor_info
            
            # Calculate match score
            match_score = 0
            if doctor_info.get('specialization'):
                for spec in required_specializations:
                    if spec in doctor_info['specialization']:
                        match_score += 30
            
            if doctor_info.get('location') and patient_location:
                if doctor_info['location'].lower() == patient_location.lower():
                    match_score += 20
            
            doctor['match_score'] = match_score
            recommendations.append(doctor)
    
    # Sort by match score
    recommendations.sort(key=lambda x: x.get('match_score', 0), reverse=True)
    
    return recommendations[:10]

@api_router.get("/patients/chat-history/{chat_type}")
async def get_chat_history(
    chat_type: str, 
    current_user: dict = Depends(get_current_user)
):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")
    
    if chat_type == "ai":
        messages = await db.chat_messages.find({
            "$or": [
                {"sender_id": current_user["id"], "chat_type": "ai_health"},
                {"receiver_id": current_user["id"], "chat_type": "ai_health"}
            ]
        }).sort("timestamp", 1).to_list(100)
    else:
        # Doctor chat - get with specific doctor
        messages = await db.chat_messages.find({
            "$or": [
                {"sender_id": current_user["id"], "chat_type": "doctor_patient"},
                {"receiver_id": current_user["id"], "chat_type": "doctor_patient"}
            ]
        }).sort("timestamp", 1).to_list(100)
    
    for msg in messages:
        msg.pop('_id', None)
    
    return messages

# ===================== DOCTOR ROUTES =====================

@api_router.get("/patients/chat-history/with/{doctor_id}")
async def get_patient_chat_with_doctor(
    doctor_id: str,
    current_user: dict = Depends(get_current_user)
):
    if current_user["user_type"] != UserType.PATIENT:
        raise HTTPException(status_code=403, detail="Access denied")

    messages = await db.chat_messages.find({
        "chat_type": "doctor_patient",
        "$or": [
            {"sender_id": current_user["id"], "receiver_id": doctor_id},
            {"sender_id": doctor_id, "receiver_id": current_user["id"]},
        ],
    }).sort("timestamp", 1).to_list(200)

    for msg in messages:
        msg.pop('_id', None)

    return messages

@api_router.get("/doctors/chat-history/{patient_id}")
async def get_doctor_chat_history(
    patient_id: str,
    current_user: dict = Depends(get_current_user)
):
    if current_user["user_type"] != UserType.DOCTOR:
        raise HTTPException(status_code=403, detail="Access denied")

    # Fetch messages exchanged between this doctor and the patient
    messages = await db.chat_messages.find({
        "chat_type": "doctor_patient",
        "$or": [
            {"sender_id": current_user["id"], "receiver_id": patient_id},
            {"sender_id": patient_id, "receiver_id": current_user["id"]},
        ],
    }).sort("timestamp", 1).to_list(200)

    for msg in messages:
        msg.pop('_id', None)

    return messages

# ===================== DOCTOR ROUTES =====================

@api_router.get("/doctors/patients/queue")
async def get_patient_queue(current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.DOCTOR:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Get doctor's specialization for better matching
    doctor_info = await db.doctor_info.find_one({"user_id": current_user["id"]})
    doctor_specializations = doctor_info.get('specialization', []) if doctor_info else []
    
    pipeline = [
        {
            "$lookup": {
                "from": "users",
                "localField": "patient_id",
                "foreignField": "id",
                "as": "patient_info"
            }
        },
        {
            "$unwind": "$patient_info"
        },
        {
            "$lookup": {
                "from": "health_info",
                "localField": "patient_id",
                "foreignField": "user_id",
                "as": "health_info"
            }
        },
        {
            "$addFields": {
                "priority_score": {
                    "$switch": {
                        "branches": [
                            {"case": {"$eq": ["$triage_level", "Critical"]}, "then": 1},
                            {"case": {"$eq": ["$triage_level", "Abnormal"]}, "then": 2},
                            {"case": {"$eq": ["$triage_level", "Moderate"]}, "then": 3},
                            {"case": {"$eq": ["$triage_level", "Stable"]}, "then": 4},
                            {"case": {"$eq": ["$triage_level", "Normal"]}, "then": 5}
                        ],
                        "default": 6
                    }
                }
            }
        },
        {
            "$sort": {"priority_score": 1, "processed_date": -1}
        }
    ]
    
    queue = await db.triage_results.aggregate(pipeline).to_list(50)
    
    # Remove MongoDB ObjectId and add match scores
    for item in queue:
        item.pop('_id', None)
        if 'patient_info' in item:
            item['patient_info'].pop('_id', None)
        if 'health_info' in item and item['health_info']:
            item['health_info'][0].pop('_id', None)
        
        # Calculate doctor-patient match score
        match_score = 0
        explanation = item.get('explanation', '').lower()
        for spec in doctor_specializations:
            if spec.lower() in explanation:
                match_score += 10
        item['doctor_match_score'] = match_score
    
    return queue

# ===================== HELPER FUNCTIONS =====================

async def update_patient_health_summary(patient_id: str):
    """Update patient health summary after new report"""
    try:
        ai_summary = await generate_health_summary_with_ai(patient_id)
        
        total_reports = await db.file_uploads.count_documents({"patient_id": patient_id})
        critical_reports = await db.triage_results.count_documents({
            "patient_id": patient_id,
            "triage_level": "Critical"
        })
        last_report = await db.file_uploads.find_one(
            {"patient_id": patient_id},
            sort=[("upload_date", -1)]
        )
        health_info = await db.health_info.find_one({"user_id": patient_id})
        chronic_conditions = health_info.get('chronic_conditions', []) if health_info else []
        
        # Update existing summary or create new one
        await db.patient_summaries.update_one(
            {"patient_id": patient_id},
            {
                "$set": {
                    "ai_summary": ai_summary.get('summary', ''),
                    "risk_level": ai_summary.get('risk_level', 'Low'),
                    "generated_at": datetime.now(timezone.utc),
                    "total_reports": total_reports,
                    "critical_reports": critical_reports,
                    "last_report_date": last_report['upload_date'] if last_report else None,
                    "chronic_conditions": chronic_conditions
                }
            },
            upsert=True
        )
    except Exception as e:
        logger.error(f"Health summary update error: {str(e)}")

# ===================== ADMIN ROUTES =====================

@api_router.get("/admin/dashboard/stats")
async def get_dashboard_stats(current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.ADMIN:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Get statistics
    total_patients = await db.users.count_documents({"user_type": UserType.PATIENT})
    total_doctors = await db.users.count_documents({"user_type": UserType.DOCTOR})
    total_reports = await db.file_uploads.count_documents({})
    
    # Get triage level counts
    triage_stats = await db.triage_results.aggregate([
        {"$group": {"_id": "$triage_level", "count": {"$sum": 1}}}
    ]).to_list(10)
    
    # Get recent critical patients
    critical_patients = await db.triage_results.find(
        {"triage_level": TriageLevel.CRITICAL}
    ).sort("processed_date", -1).limit(10).to_list(10)
    
    # Remove MongoDB ObjectId before returning
    for patient in critical_patients:
        patient.pop('_id', None)
    
    return {
        "total_patients": total_patients,
        "total_doctors": total_doctors,
        "total_reports": total_reports,
        "triage_stats": triage_stats,
        "critical_patients": critical_patients
    }

@api_router.get("/admin/patients/critical")
async def get_critical_patients(current_user: dict = Depends(get_current_user)):
    if current_user["user_type"] != UserType.ADMIN:
        raise HTTPException(status_code=403, detail="Access denied")
    
    pipeline = [
        {"$match": {"triage_level": TriageLevel.CRITICAL}},
        {
            "$lookup": {
                "from": "users",
                "localField": "patient_id",
                "foreignField": "id",
                "as": "patient_info"
            }
        },
        {"$unwind": "$patient_info"},
        {"$sort": {"processed_date": -1}}
    ]
    
    critical_patients = await db.triage_results.aggregate(pipeline).to_list(20)
    
    # Remove MongoDB ObjectId before returning
    for patient in critical_patients:
        patient.pop('_id', None)
        if 'patient_info' in patient:
            patient['patient_info'].pop('_id', None)
    
    return critical_patients

# ===================== TEST ROUTES =====================

@api_router.get("/")
async def root():
    return {"message": "HealthRank AI Triage System API - Enhanced Version"}

@api_router.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.now(timezone.utc)}

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

# Mount Socket.IO
app.mount("/socket.io", socket_app)