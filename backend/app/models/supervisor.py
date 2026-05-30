from typing import Optional
from langgraph.graph import MessagesState


class SupervisorState(MessagesState):
    student_id: str
    intent: str = ""
    pending_tasks: list[str] = []
    current_agent: str = ""
    result: dict = {}
    student_profile: dict = {}
    safe: bool = True
    safety_reason: str = ""
    iteration_count: int = 0
    params: dict = {}
