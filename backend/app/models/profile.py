from pydantic import BaseModel, Field
from typing import Optional

class StudentProfile(BaseModel):
    student_id: str
    knowledge_map: dict[str, float] = {}
    cognitive_style: Optional[str] = None   # 视觉型/逻辑型/阅读型
    learning_pace: Optional[str] = None     # 快/中/慢
    weak_points: list[str] = []
    preferred_resources: list[str] = []
    learning_goal: Optional[str] = None
    interaction_history: list[dict] = []
