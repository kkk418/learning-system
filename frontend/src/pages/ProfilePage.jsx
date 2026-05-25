import { useEffect, useRef, useState } from "react";
import { Card, Input, Button, Space, message, Tag, Descriptions, Row, Col } from "antd";
import { SendOutlined } from "@ant-design/icons";
import { postSSE, getStudentId } from "../api";
import ProfileRadar from "../components/ProfileRadar.jsx";

export default function ProfilePage() {
  const studentId = getStudentId();
  const [chat, setChat] = useState([
    { role: "assistant", content: "你好！我是你的学习顾问。先聊聊你想学什么？比如目标、当前掌握的内容、喜欢的学习方式都可以告诉我。" },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(null);
  const listRef = useRef(null);

  const refreshProfile = async () => {
    try {
      const res = await fetch(`/api/v1/profile/${studentId}`);
      if (res.ok) setProfile(await res.json());
    } catch {}
  };

  useEffect(() => {
    refreshProfile();
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [chat]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    setChat((c) => [...c, { role: "user", content: text }, { role: "assistant", content: "" }]);

    try {
      await postSSE(
        "/api/v1/profile/conversation",
        { student_id: studentId, message: text },
        (ev) => {
          if (ev.event !== "message") return;
          if (ev.data.profile_update) {
            setProfile((p) => ({ ...(p || {}), ...ev.data.profile_update }));
            message.success("已更新画像");
            return;
          }
          if (ev.data.reply) {
            setChat((c) => {
              const last = c[c.length - 1];
              return [...c.slice(0, -1), { ...last, content: last.content + ev.data.reply }];
            });
          }
        }
      );
      refreshProfile();
    } catch (e) {
      message.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Row gutter={16}>
      <Col span={14}>
        <Card title="对话式画像构建" bodyStyle={{ padding: 0, height: 560, display: "flex", flexDirection: "column" }}>
          <div ref={listRef} style={{ flex: 1, overflow: "auto", padding: 16 }}>
            <div className="chat-list">
              {chat.map((m, i) => (
                <div key={i} className={m.role === "user" ? "bubble-user" : "bubble-bot"} style={{ alignSelf: m.role === "user" ? "flex-end" : "flex-start", whiteSpace: "pre-wrap" }}>
                  {m.content || (busy && i === chat.length - 1 ? "..." : "")}
                </div>
              ))}
            </div>
          </div>
          <div style={{ borderTop: "1px solid #f0f0f0", padding: 12 }}>
            <Space.Compact style={{ width: "100%" }}>
              <Input
                placeholder="输入消息，回车发送"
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
        <Card title="画像概览（6维度）" style={{ marginBottom: 16 }}>
          <ProfileRadar profile={profile} />
        </Card>
        <Card title="画像字段">
          <Descriptions column={1} size="small">
            <Descriptions.Item label="学生ID">{studentId}</Descriptions.Item>
            <Descriptions.Item label="认知风格">{profile?.cognitive_style || "—"}</Descriptions.Item>
            <Descriptions.Item label="学习节奏">{profile?.learning_pace || "—"}</Descriptions.Item>
            <Descriptions.Item label="学习目标">{profile?.learning_goal || "—"}</Descriptions.Item>
            <Descriptions.Item label="薄弱点">
              {profile?.weak_points?.length ? profile.weak_points.map((w) => <Tag key={w} color="red">{w}</Tag>) : "—"}
            </Descriptions.Item>
            <Descriptions.Item label="偏好资源">
              {profile?.preferred_resources?.length ? profile.preferred_resources.map((w) => <Tag key={w} color="blue">{w}</Tag>) : "—"}
            </Descriptions.Item>
          </Descriptions>
        </Card>
      </Col>
    </Row>
  );
}
