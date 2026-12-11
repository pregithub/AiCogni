import os
from datetime import datetime
from typing import Any

from fastapi import FastAPI, Depends, HTTPException, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from .database import Base, engine, get_db, SessionLocal
from .models import Project, Submission, User, Session as SessionModel
from .schemas import (
    ProjectCreate, ProjectOut, SubmissionOut, DraftIn, SubmitIn, ProjectBundleOut,
    RegisterIn, LoginIn, AuthOut, MeOut, AdminUserUpdate, AdminUserOut,
)
from .schema_store import load_schema, validate_payload, STAGES, STAGE_VERSION, get_prompt_version
from .llm import polish_payload, build_baidu_prompt
from .auth import (
    hash_password, verify_password, validate_username, validate_password,
    create_session, destroy_session, destroy_user_sessions,
    get_current_user, get_current_user_optional, get_current_user_optional_dep,
    require_admin, user_to_out,
)

Base.metadata.create_all(bind=engine)

# lightweight sqlite migration for MVP
def _ensure_columns():
    with engine.connect() as conn:
        rows = conn.exec_driver_sql("PRAGMA table_info(submissions)").fetchall()
        cols = {r[1] for r in rows}
        if "polished_prompt" not in cols:
            conn.exec_driver_sql("ALTER TABLE submissions ADD COLUMN polished_prompt TEXT")
            conn.commit()
_ensure_columns()

app = FastAPI(title="AiCogni API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _get_or_create_submission(db: Session, project_id: str, stage: str) -> Submission:
    sub = db.query(Submission).filter(Submission.project_id == project_id, Submission.stage == stage).first()
    if not sub:
        sub = Submission(project_id=project_id, stage=stage, schema_version=STAGE_VERSION, status="draft", payload_raw={})
        db.add(sub)
        db.commit()
        db.refresh(sub)
    return sub


def _submission_to_out(sub: Submission) -> SubmissionOut:
    return SubmissionOut.model_validate(sub)


def _run_polish(submission_id: str):
    db = SessionLocal()
    try:
        sub = db.query(Submission).filter(Submission.id == submission_id).first()
        if not sub:
            return
        sub.polish_status = "pending"
        sub.polish_error = None
        sub.prompt_version = get_prompt_version(sub.stage)
        sub.model = os.getenv("LLM_MODEL", "mock-local")
        db.commit()
        try:
            polished = polish_payload(sub.stage, sub.payload_raw or {})
            # second schema validation
            errors = validate_payload(sub.stage, polished)
            if errors:
                # try to salvage: keep only valid-typed known fields by merging over raw
                merged = dict(sub.payload_raw or {})
                for k, v in polished.items():
                    if k in merged:
                        if isinstance(merged[k], list):
                            merged[k] = v if isinstance(v, list) else merged[k]
                        elif isinstance(merged[k], str):
                            merged[k] = v if isinstance(v, str) else merged[k]
                        else:
                            merged[k] = v
                polished = merged
                errors2 = validate_payload(sub.stage, polished)
                if errors2:
                    raise ValueError("Polished result failed schema validation: " + str(errors2[:3]))
            sub.payload_polished = polished
            sub.polished_prompt = build_baidu_prompt(sub.stage, polished)
            sub.polish_status = "done"
            sub.polish_error = None
        except Exception as e:
            # fallback: keep raw, mark failed
            sub.polish_status = "failed"
            sub.polish_error = str(e)[:1000]
            sub.payload_polished = None
            sub.polished_prompt = build_baidu_prompt(sub.stage, sub.payload_raw or {})
        sub.updated_at = datetime.utcnow()
        db.commit()
    finally:
        db.close()


@app.get("/api/health")
def health():
    return {"ok": True}


# ---- Auth ----

@app.post("/api/auth/register", response_model=AuthOut, status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    username = data.username.strip()
    u_err = validate_username(username)
    if u_err:
        raise HTTPException(400, u_err)
    p_err = validate_password(data.password)
    if p_err:
        raise HTTPException(400, p_err)
    existing = db.query(User).filter(User.username == username).first()
    if existing:
        raise HTTPException(409, "用户名已存在")
    role = "admin" if db.query(User).count() == 0 else "user"
    user = User(
        username=username,
        email=data.email.strip(),
        password_hash=hash_password(data.password),
        role=role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_session(db, user.id)
    return {"token": token, "user": user_to_out(user)}


@app.post("/api/auth/login", response_model=AuthOut)
def login(data: LoginIn, db: Session = Depends(get_db)):
    if not data.username or not data.password:
        raise HTTPException(400, "请输入用户名和密码")
    user = db.query(User).filter(User.username == data.username.strip()).first()
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "用户名或密码错误")
    token = create_session(db, user.id)
    return {"token": token, "user": user_to_out(user)}


@app.post("/api/auth/logout")
def logout(request: Request, db: Session = Depends(get_db)):
    from .auth import extract_token
    token = extract_token(request)
    if not token:
        raise HTTPException(401, "未登录")
    destroy_session(db, token)
    return {"ok": True}


@app.get("/api/auth/me", response_model=MeOut)
def me(user: User = Depends(get_current_user)):
    return {"user": user_to_out(user)}


# ---- Admin ----

@app.get("/api/admin/stats")
def admin_stats(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return {
        "users": db.query(User).count(),
        "projects": db.query(Project).count(),
        "submissions": db.query(Submission).count(),
        "submitted": db.query(Submission).filter(Submission.status == "submitted").count(),
    }


@app.get("/api/admin/users")
def admin_list_users(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.created_at.asc()).all()
    out = []
    for u in users:
        item = user_to_out(u)
        item["project_count"] = db.query(Project).filter(Project.user_id == u.id).count()
        out.append(item)
    return {"users": out}


@app.patch("/api/admin/users/{user_id}")
def admin_update_user(
    user_id: str,
    data: AdminUserUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(404, "用户不存在")
    if data.role is not None:
        if data.role not in ("admin", "user"):
            raise HTTPException(400, "无效角色")
        if target.id == admin.id and data.role != "admin":
            raise HTTPException(400, "不能取消自己的管理员权限")
        target.role = data.role
    if data.email is not None:
        target.email = data.email.strip()
    if data.password:
        p_err = validate_password(data.password)
        if p_err:
            raise HTTPException(400, p_err)
        target.password_hash = hash_password(data.password)
        destroy_user_sessions(db, target.id)
    db.commit()
    db.refresh(target)
    return {"user": user_to_out(target)}


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(
    user_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user_id == admin.id:
        raise HTTPException(400, "不能删除自己")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(404, "用户不存在")
    destroy_user_sessions(db, target.id)
    db.query(Project).filter(Project.user_id == user_id).update({"user_id": None})
    db.delete(target)
    db.commit()
    return {"ok": True}




@app.delete("/api/admin/submissions/{submission_id}")
def admin_delete_submission(
    submission_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target = db.query(Submission).filter(Submission.id == submission_id).first()
    if not target:
        raise HTTPException(404, "提交不存在")
    db.delete(target)
    db.commit()
    return {"ok": True}

@app.get("/api/forms/{stage}/schema")
def get_form_schema(stage: str):
    if stage not in STAGES:
        raise HTTPException(404, "Unknown stage")
    return load_schema(stage)


@app.post("/api/projects", response_model=ProjectOut)
def create_project(data: ProjectCreate, request: Request, db: Session = Depends(get_db)):
    from .auth import get_current_user_optional
    user = get_current_user_optional(request, db)
    p = Project(name=data.name, owner=data.owner, project_type=data.project_type, user_id=user.id if user else None)
    db.add(p)
    db.commit()
    db.refresh(p)
    # precreate submissions
    for stage in STAGES:
        db.add(Submission(project_id=p.id, stage=stage, schema_version=STAGE_VERSION, status="draft", payload_raw={}))
    db.commit()
    return p


@app.get("/api/projects/{project_id}", response_model=ProjectBundleOut)
def get_project(project_id: str, db: Session = Depends(get_db)):
    p = db.query(Project).filter(Project.id == project_id).first()
    if not p:
        raise HTTPException(404, "Project not found")
    subs = db.query(Submission).filter(Submission.project_id == project_id).all()
    by_stage = {stage: None for stage in STAGES}
    for s in subs:
        by_stage[s.stage] = _submission_to_out(s)
    # ensure all stages exist
    for stage in STAGES:
        if by_stage[stage] is None:
            s = _get_or_create_submission(db, project_id, stage)
            by_stage[stage] = _submission_to_out(s)
    return {"project": p, "submissions": by_stage}


@app.put("/api/projects/{project_id}/submissions/{stage}/draft", response_model=SubmissionOut)
def save_draft(project_id: str, stage: str, data: DraftIn, db: Session = Depends(get_db)):
    if stage not in STAGES:
        raise HTTPException(404, "Unknown stage")
    p = db.query(Project).filter(Project.id == project_id).first()
    if not p:
        raise HTTPException(404, "Project not found")
    sub = _get_or_create_submission(db, project_id, stage)
    sub.payload_raw = data.payload or {}
    sub.status = "draft" if sub.status != "submitted" else sub.status
    sub.updated_at = datetime.utcnow()
    # update project meta from shared fields
    payload = sub.payload_raw
    if payload.get("project_name"):
        p.name = payload["project_name"]
    if payload.get("creator_name"):
        p.owner = payload["creator_name"]
    if payload.get("project_type"):
        p.project_type = payload["project_type"]
    db.commit()
    db.refresh(sub)
    return sub


@app.post("/api/projects/{project_id}/submissions/{stage}/submit", response_model=SubmissionOut)
def submit(project_id: str, stage: str, data: SubmitIn, background: BackgroundTasks, db: Session = Depends(get_db)):
    if stage not in STAGES:
        raise HTTPException(404, "Unknown stage")
    p = db.query(Project).filter(Project.id == project_id).first()
    if not p:
        raise HTTPException(404, "Project not found")
    payload = data.payload or {}
    errors = validate_payload(stage, payload)
    if errors:
        raise HTTPException(422, {"message": "表单校验失败", "errors": errors})
    sub = _get_or_create_submission(db, project_id, stage)
    sub.payload_raw = payload
    sub.status = "submitted"
    sub.submitted_at = datetime.utcnow()
    sub.updated_at = datetime.utcnow()
    sub.polish_status = "pending"
    sub.polish_error = None
    sub.payload_polished = None
    sub.polished_prompt = None
    sub.prompt_version = get_prompt_version(stage)
    sub.model = os.getenv("LLM_MODEL", "mock-local")
    # sync project meta
    if payload.get("project_name"):
        p.name = payload["project_name"]
    if payload.get("creator_name"):
        p.owner = payload["creator_name"]
    if payload.get("project_type"):
        p.project_type = payload["project_type"]
    db.commit()
    db.refresh(sub)
    background.add_task(_run_polish, sub.id)
    return sub


@app.get("/api/submissions/{submission_id}", response_model=SubmissionOut)
def get_submission(submission_id: str, db: Session = Depends(get_db)):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(404, "Submission not found")
    return sub


@app.post("/api/submissions/{submission_id}/polish", response_model=SubmissionOut)
def retry_polish(submission_id: str, background: BackgroundTasks, db: Session = Depends(get_db)):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(404, "Submission not found")
    if not sub.payload_raw:
        raise HTTPException(400, "No raw payload to polish")
    sub.polish_status = "pending"
    sub.polish_error = None
    db.commit()
    db.refresh(sub)
    background.add_task(_run_polish, sub.id)
    return sub


@app.post("/api/submissions/{submission_id}/accept-polish", response_model=SubmissionOut)
def accept_polish(submission_id: str, db: Session = Depends(get_db)):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(404, "Submission not found")
    if sub.polish_status != "done" or not sub.payload_polished:
        raise HTTPException(400, "No polished payload to accept")
    # validate before accepting
    errors = validate_payload(sub.stage, sub.payload_polished)
    if errors:
        raise HTTPException(422, {"message": "Polished payload invalid", "errors": errors})
    sub.payload_raw = sub.payload_polished
    sub.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(sub)
    return sub
