from pydantic import BaseModel
from typing import Literal
from langgraph.graph import MessagesState

ResourceType = Literal["document", "mindmap", "quiz", "code", "video_script"]

class LearningResource(BaseModel):
    resource_id: str
    type: ResourceType
    chapter: str
    title: str
    data: str

class ResourceGenState(MessagesState):
    student_profile: dict
    chapter_id: str
    chapter_title: str
    outline: str
    doc_content: str
    quiz_list: list[dict]
    mindmap_mermaid: str
    code_example: str
    video_script: str
    current_step: str
