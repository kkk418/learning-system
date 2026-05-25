import { useState } from "react";
import { Card, Input, Button, Space, message, Tag, Empty, Select } from "antd";
import { SendOutlined, BookOutlined } from "@ant-design/icons";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { postSSE, getStudentId } from "../api";

const CHAPTER_OPTIONS = [
  { value: "", label: "全部章节" },
  { value: "线性回归", label: "线性回归" },
  { value: "逻辑回归", label: "逻辑回归" },
  { value: "梯度下降", label: "梯度下降" },
  { value: "决策树", label: "决策树" },
  { value: "神经网络入门", label: "神经网络入门" },
];

export default function QAPage() {
  const studentId = getStudentId();
  const [question, setQuestion] = useState("");
  const [chapter, setChapter] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [blocked, setBlocked] = useState("");

  const ask = async () => {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setAnswer(null);
    setBlocked("");
    try {
      await postSSE(
        "/api/v1/qa/ask",
        { student_id: studentId, question: q, context_chapter: chapter },
        (ev) => {
          if (ev.event === "answer") setAnswer(ev.data);
          else if (ev.event === "blocked") setBlocked(ev.data.reason || "内容被拦截");
        }
      );
    } catch (e) {
      message.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card title={<span><BookOutlined /> 智能答疑（RAG）</span>} style={{ marginBottom: 16 }}>
        <Space.Compact style={{ width: "100%", marginBottom: 12 }}>
          <Select
            value={chapter}
            onChange={setChapter}
            options={CHAPTER_OPTIONS}
            style={{ width: 180 }}
          />
          <Input
            placeholder="输入你的问题，回车提问"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onPressEnter={ask}
            disabled={busy}
          />
          <Button type="primary" icon={<SendOutlined />} loading={busy} onClick={ask}>
            提问
          </Button>
        </Space.Compact>
        <div style={{ color: "#999", fontSize: 12 }}>
          基于课程知识库检索后由星火大模型作答，答案带引用来源。
        </div>
      </Card>

      <Card title="回答">
        {blocked && <Tag color="red">已拦截：{blocked}</Tag>}
        {!answer && !blocked && <Empty description="提问后展示" />}
        {answer && (
          <>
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
              {answer.answer}
            </ReactMarkdown>
            {answer.sources?.length > 0 && (
              <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px dashed #eee" }}>
                <span style={{ color: "#666", marginRight: 8 }}>参考来源：</span>
                {answer.sources.map((s, i) => (
                  <Tag color="blue" key={i}>
                    {s.chapter}{s.section ? ` · ${s.section}` : ""}
                  </Tag>
                ))}
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
