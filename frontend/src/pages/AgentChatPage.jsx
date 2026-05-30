import { useEffect, useRef, useState } from "react";
import { Card, Input, Button, Space, message, Tag, Row, Col, Collapse, Empty, Descriptions } from "antd";
import { SendOutlined, RobotOutlined, UserOutlined, BranchesOutlined } from "@ant-design/icons";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { postSSE, getStudentId } from "../api";
import MermaidView from "../components/MermaidView.jsx";

const AGENT_LABELS = {
  profile: "画像构建",
  path: "学习路径",
  qa: "智能答疑",
  resources: "资源生成",
};

const AGENT_COLORS = {
  profile: "blue",
  path: "green",
  qa: "orange",
  resources: "purple",
};

export default function AgentChatPage() {
  const studentId = getStudentId();
  const [chat, setChat] = useState([
    {
      role: "assistant",
      content: "你好！我是中台智能助手，背后有4个专业Agent协同工作：\n\n- **画像Agent**：评估你的学习画像\n- **路径Agent**：规划个性化学习路径\n- **答疑Agent**：基于知识库回答问题\n- **资源Agent**：生成5类学习资料\n\n需要复合任务时我会自动串联多个Agent，例如'评估我的水平并规划学习路径'。",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [currentIntent, setCurrentIntent] = useState(null);
  const [results, setResults] = useState({});
  const [profile, setProfile] = useState(null);
  const listRef = useRef(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [chat]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    setCurrentIntent(null);
    setResults({});

    setChat((c) => [...c, { role: "user", content: text }, { role: "assistant", content: "...", pending: true }]);

    try {
      await postSSE(
        "/api/v1/agent/chat",
        { student_id: studentId, message: text },
        (ev) => {
          if (ev.event === "blocked") {
            setChat((c) => {
              const rest = c.slice(0, -1);
              return [...rest, { role: "assistant", content: `[安全拦截] ${ev.data.reason}`, error: true }];
            });
            return;
          }

          if (ev.event === "intent") {
            setCurrentIntent(ev.data);
            const labels = (ev.data.tasks || []).map((t) => AGENT_LABELS[t.replace("_agent", "")] || t).join(" → ");
            setChat((c) => {
              const rest = c.slice(0, -1);
              return [...rest, { role: "system", content: `调度决策: ${labels}`, intent: true }];
            });
          }

          if (ev.event === "progress") {
            const ag = ev.data.agent;
            setChat((c) => {
              const rest = c.slice(0, -1);
              return [...rest, { role: "system", content: `正在执行: ${AGENT_LABELS[ag] || ag}...`, intent: true, agent: ag }];
            });
          }

          if (ev.event === "result") {
            const ag = ev.data.agent;
            setResults((r) => ({ ...r, [ag]: ev.data.data }));

            if (ag === "profile") {
              if (ev.data.data.profile_update) {
                setProfile((p) => ({ ...(p || {}), ...ev.data.data.profile_update }));
                message.success("画像已更新");
              }
              setChat((c) => {
                const rest = c.slice(0, -1);
                return [
                  ...rest,
                  { role: "assistant", content: ev.data.data.reply || "(已分析)", agent: "profile" },
                ];
              });
            } else if (ag === "path") {
              const p = ev.data.data;
              const summary = `学习路径: ${p.reason || ""}，共${(p.path || []).length}个知识点，预计${p.total_duration_min || 0}分钟。`;
              setChat((c) => {
                const rest = c.slice(0, -1);
                return [...rest, { role: "assistant", content: summary, agent: "path", pathData: p }];
              });
            } else if (ag === "qa") {
              setChat((c) => {
                const rest = c.slice(0, -1);
                return [...rest, { role: "assistant", content: ev.data.data.answer || "", agent: "qa", qaData: ev.data.data }];
              });
            } else if (ag === "resources") {
              const items = [];
              if (ev.data.data.doc_content) items.push("文档");
              if ((ev.data.data.quiz_list || []).length) items.push(`${ev.data.data.quiz_list.length}道练习题`);
              if (ev.data.data.mindmap_mermaid) items.push("思维导图");
              if (ev.data.data.code_example) items.push("代码案例");
              if (ev.data.data.video_script) items.push("视频脚本");
              setChat((c) => {
                const rest = c.slice(0, -1);
                return [...rest, { role: "assistant", content: `已生成: ${items.join("、")}`, agent: "resources", resData: ev.data.data }];
              });
            }
          }

          if (ev.event === "done") {
            setCurrentIntent(null);
            setChat((c) => c.filter((m) => !m.pending && !m.intent));
          }
        }
      );
    } catch (e) {
      message.error(e.message);
      setChat((c) => {
        const rest = c.slice(0, -1);
        return [...rest, { role: "assistant", content: `请求失败: ${e.message}`, error: true }];
      });
    } finally {
      setBusy(false);
    }
  };

  const filteredChat = chat.filter((m) => !m.pending && !m.intent);

  return (
    <Row gutter={16}>
      <Col span={14}>
        <Card
          title={<span><RobotOutlined /> 中台智能助手（多Agent协同）</span>}
          bodyStyle={{ padding: 0, height: 560, display: "flex", flexDirection: "column" }}
        >
          <div ref={listRef} style={{ flex: 1, overflow: "auto", padding: 16 }}>
            <div className="chat-list">
              {filteredChat.map((m, i) => (
                <div
                  key={i}
                  style={{ marginBottom: 8, display: "flex", flexDirection: "column", alignItems: m.role === "user" ? "flex-end" : "flex-start" }}
                >
                  {m.agent && (
                    <Tag color={AGENT_COLORS[m.agent]} style={{ marginBottom: 4 }}>
                      {AGENT_LABELS[m.agent]}
                    </Tag>
                  )}
                  <div
                    className={m.role === "user" ? "bubble-user" : "bubble-bot"}
                    style={{
                      whiteSpace: "pre-wrap",
                      borderLeft: m.error ? "3px solid #ff4d4f" : m.role === "user" ? undefined : "1px solid #f0f0f0",
                      background: m.error ? "#fff2f0" : undefined,
                    }}
                  >
                    {m.role === "assistant" && (m.agent === "qa" || m.agent === "resources") ? (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          code({ inline, className, children }) {
                            const lang = /language-(\w+)/.exec(className || "")?.[1];
                            if (inline) return <code>{children}</code>;
                            return <SyntaxHighlighter style={oneDark} language={lang || "text"}>{String(children).replace(/\n$/, "")}</SyntaxHighlighter>;
                          },
                        }}
                      >
                        {m.content}
                      </ReactMarkdown>
                    ) : (
                      m.content
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ borderTop: "1px solid #f0f0f0", padding: 12 }}>
            {currentIntent && (
              <div style={{ marginBottom: 8 }}>
                {(currentIntent.tasks || []).map((t, i) => {
                  const ag = t.replace("_agent", "");
                  return <Tag key={i} color={AGENT_COLORS[ag]}>{AGENT_LABELS[ag]}</Tag>;
                })}
              </div>
            )}
            <Space.Compact style={{ width: "100%" }}>
              <Input
                placeholder="输入消息，试试: 根据我的薄弱点规划学习路径..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPressEnter={send}
                disabled={busy}
              />
              <Button type="primary" icon={<SendOutlined />} onClick={send} loading={busy}>
                发送
              </Button>
            </Space.Compact>
          </div>
        </Card>
      </Col>

      <Col span={10}>
        {profile && (
          <Card title="学习画像" size="small" style={{ marginBottom: 16 }}>
            <Descriptions column={1} size="small">
              <Descriptions.Item label="认知风格">{profile.cognitive_style || "—"}</Descriptions.Item>
              <Descriptions.Item label="学习节奏">{profile.learning_pace || "—"}</Descriptions.Item>
              <Descriptions.Item label="学习目标">{profile.learning_goal || "—"}</Descriptions.Item>
              <Descriptions.Item label="薄弱点">
                {profile.weak_points?.length ? profile.weak_points.map((w) => <Tag key={w} color="red">{w}</Tag>) : "—"}
              </Descriptions.Item>
              <Descriptions.Item label="偏好资源">
                {profile.preferred_resources?.length ? profile.preferred_resources.map((r) => <Tag key={r} color="blue">{r}</Tag>) : "—"}
              </Descriptions.Item>
            </Descriptions>
          </Card>
        )}

        {results.path && (
          <Card title={<span><BranchesOutlined /> 学习路径</span>} size="small" style={{ marginBottom: 16 }}>
            <MermaidView chart={`graph TD\n${(results.path.path || []).map((n, i) => {
              const next = results.path.path[i + 1];
              return next ? `  ${n.id}["${n.title}"] --> ${next.id}["${next.title}"]` : `  ${n.id}["${n.title}"]`;
            }).join("\n")}`} />
            <Descriptions column={1} size="small" style={{ marginTop: 12 }}>
              <Descriptions.Item label="总时长">{results.path.total_duration_min} 分钟</Descriptions.Item>
              <Descriptions.Item label="理由">{results.path.reason}</Descriptions.Item>
            </Descriptions>
          </Card>
        )}

        {results.qa && (
          <Card title="答疑来源" size="small" style={{ marginBottom: 16 }}>
            {results.qa.sources?.length > 0 ? (
              results.qa.sources.map((s, i) => (
                <Tag color="blue" key={i}>{s.chapter}{s.section ? ` · ${s.section}` : ""}</Tag>
              ))
            ) : (
              <Empty description="无来源引用" />
            )}
          </Card>
        )}

        {results.resources && (
          <Card title="生成的资源" size="small">
            <Collapse
              size="small"
              items={[
                results.resources.mindmap_mermaid && {
                  key: "mindmap",
                  label: "思维导图",
                  children: <MermaidView chart={results.resources.mindmap_mermaid} />,
                },
                (results.resources.quiz_list || []).length > 0 && {
                  key: "quiz",
                  label: `练习题 (${results.resources.quiz_list.length}道)`,
                  children: (
                    <ol>
                      {results.resources.quiz_list.map((q, i) => (
                        <li key={i} style={{ marginBottom: 8 }}>
                          <strong>{q.q}</strong>
                          <br />
                          {(q.options || []).join("  ")}
                          <br />
                          <Tag color="green">答案: {q.answer}</Tag>
                          {q.explanation && <span style={{ color: "#666", fontSize: 12 }}>{q.explanation}</span>}
                        </li>
                      ))}
                    </ol>
                  ),
                },
              ].filter(Boolean)}
            />
          </Card>
        )}

        {!profile && !results.path && !results.qa && !results.resources && (
          <Card size="small">
            <Empty description="发送消息后，各Agent的执行结果将在此展示" />
          </Card>
        )}
      </Col>
    </Row>
  );
}
