from langgraph.graph import StateGraph, END
from app.models.supervisor import SupervisorState
from app.agents.supervisor_nodes import (
    safety_node,
    supervisor_node,
    profile_agent_node,
    path_agent_node,
    resource_agent_node,
    qa_agent_node,
    router_from_supervisor,
    router_after_agent,
)

AGENT_NAMES = ["profile_agent", "path_agent", "resource_agent", "qa_agent"]


def build_supervisor_graph():
    g = StateGraph(SupervisorState)

    g.add_node("safety", safety_node)
    g.add_node("supervisor", supervisor_node)
    g.add_node("profile_agent", profile_agent_node)
    g.add_node("path_agent", path_agent_node)
    g.add_node("resource_agent", resource_agent_node)
    g.add_node("qa_agent", qa_agent_node)

    g.set_entry_point("safety")

    # safety → supervisor (if safe) or END (if blocked)
    g.add_conditional_edges(
        "safety",
        lambda s: "supervisor" if s.get("safe", True) else "__end__",
        {"supervisor": "supervisor", "__end__": END},
    )

    # supervisor → target agent or END
    supervisor_dests = {name: name for name in AGENT_NAMES}
    supervisor_dests["__end__"] = END
    g.add_conditional_edges("supervisor", router_from_supervisor, supervisor_dests)

    # each agent → next agent (loop) or END
    agent_dests = {name: name for name in AGENT_NAMES}
    agent_dests["__end__"] = END
    for name in AGENT_NAMES:
        g.add_conditional_edges(name, router_after_agent, agent_dests)

    return g.compile()


supervisor_graph = build_supervisor_graph()
