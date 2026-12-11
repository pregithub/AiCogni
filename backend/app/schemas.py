from typing import Any, Literal, Optional
from pydantic import BaseModel, Field
from datetime import datetime

Stage = Literal["inspiration", "design", "test", "roadshow"]

class ProjectCreate(BaseModel):
    name: str = ""
    owner: str = ""
    project_type: str = ""

class ProjectOut(BaseModel):
    id: str
    name: str
    owner: str
    project_type: str
    created_at: datetime

    class Config:
        from_attributes = True

class SubmissionOut(BaseModel):
    id: str
    project_id: str
    stage: Stage
    schema_version: str
    status: str
    payload_raw: dict[str, Any] = Field(default_factory=dict)
    payload_polished: Optional[dict[str, Any]] = None
    polish_status: str
    polish_error: Optional[str] = None
    model: Optional[str] = None
    prompt_version: Optional[str] = None
    polished_prompt: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    submitted_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class DraftIn(BaseModel):
    payload: dict[str, Any] = Field(default_factory=dict)

class SubmitIn(BaseModel):
    payload: dict[str, Any] = Field(default_factory=dict)

class ProjectBundleOut(BaseModel):
    project: ProjectOut
    submissions: dict[str, Optional[SubmissionOut]]

class RegisterIn(BaseModel):
    username: str
    password: str
    email: str = ""

class LoginIn(BaseModel):
    username: str
    password: str

class AuthOut(BaseModel):
    token: str
    user: dict

class MeOut(BaseModel):
    user: dict

class AdminUserUpdate(BaseModel):
    role: Optional[str] = None
    email: Optional[str] = None
    password: Optional[str] = None

class AdminUserOut(BaseModel):
    id: str
    username: str
    email: str = ""
    role: str
    created_at: Optional[datetime] = None
    project_count: int = 0
