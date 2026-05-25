import json
import uuid
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from app.agents.resource_graph import resource_graph
from app.services.profile_service import get_profile, chat_and_update
from app.services.rag_service import answer_question
from app.services.path_service import plan_path
from app.services.safety_service import keyword_check, safety_check

router = APIRouter()


class ChatRequest(BaseModel):
    student_id: str
    message: str


class GenerateRequest(BaseModel):
    student_id: str
    chapter_id: str
    chapter_title: str


class PathRequest(BaseModel):
    student_id: str
    target_chapter_id: str | None = None


class QARequest(BaseModel):
    student_id: str
    question: str
    context_chapter: str = ""


async def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/profile/conversation")
async def profile_conversation(req: ChatRequest):
    ok, reason = keyword_check(req.message)
    if not ok:
        raise HTTPException(status_code=400, detail=f"输入未通过安全检查: {reason}")

    async def stream():
        async for chunk in chat_and_update(req.student_id, req.message):
            yield await _sse("message", chunk)

    return StreamingResponse(stream(), media_type="text/event-stream")


@router.get("/profile/{student_id}")
async def get_profile_endpoint(student_id: str):
    return get_profile(student_id).model_dump()


@router.post("/resources/generate")
async def generate_resources(req: GenerateRequest):
    profile = get_profile(req.student_id)

    async def stream():
        yield await _sse("progress", {"step": "designer", "status": "running", "message": "正在生成大纲..."})

        init_state = {
            "student_profile": profile.model_dump(),
            "chapter_id": req.chapter_id,
            "chapter_title": req.chapter_title,
            "outline": "", "doc_content": "", "quiz_list": [],
            "mindmap_mermaid": "", "code_example": "", "video_script": "",
            "current_step": "", "messages": [],
        }

        step_labels = {
            "doc": "课程文档", "quiz": "练习题",
            "mindmap": "思维导图", "code": "代码案例", "video": "视频脚本",
        }
        type_map = {
            "doc": "document", "quiz": "quiz",
            "mindmap": "mindmap", "code": "code", "video": "video_script",
        }
        field_map = {
            "doc": "doc_content", "quiz": "quiz_list",
            "mindmap": "mindmap_mermaid", "code": "code_example", "video": "video_script",
        }

        final_state = {}
        async for event in resource_graph.astream(init_state):
            node = list(event.keys())[0]
            final_state.update(event[node])
            if node == "designer":
                yield await _sse("progress", {"step": "designer", "status": "done"})
                for s in step_labels:
                    yield await _sse("progress", {"step": s, "status": "running", "message": f"正在生成{step_labels[s]}..."})
            elif node in step_labels:
                yield await _sse("progress", {"step": node, "status": "done"})
                data_val = final_state.get(field_map[node])
                payload_str = data_val if isinstance(data_val, str) else json.dumps(data_val, ensure_ascii=False)
                check = await safety_check(payload_str, deep=False)
                if not check["safe"]:
                    yield await _sse("blocked", {
                        "step": node, "reason": check["reason"],
                    })
                    continue
                yield await _sse("result", {
                    "resource_id": str(uuid.uuid4()),
                    "type": type_map[node],
                    "chapter": req.chapter_title,
                    "title": f"{req.chapter_title} - {step_labels[node]}",
                    "data": payload_str,
                })

        yield await _sse("done", {})

    return StreamingResponse(stream(), media_type="text/event-stream")


@router.post("/path/plan")
async def plan_learning_path(req: PathRequest):
    profile = get_profile(req.student_id).model_dump()
    return await plan_path(profile, req.target_chapter_id)


@router.post("/qa/ask")
async def qa_ask(req: QARequest):
    ok, reason = keyword_check(req.question)
    if not ok:
        raise HTTPException(status_code=400, detail=f"问题未通过安全检查: {reason}")

    async def stream():
        result = await answer_question(req.student_id, req.question, req.context_chapter)
        check = await safety_check(result["answer"], deep=False)
        if not check["safe"]:
            yield await _sse("blocked", {"reason": check["reason"]})
            return
        yield await _sse("answer", result)

    return StreamingResponse(stream(), media_type="text/event-stream")
