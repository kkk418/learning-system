import { Layout, Menu } from "antd";
import { Link, Route, Routes, Navigate, useLocation } from "react-router-dom";
import ProfilePage from "./pages/ProfilePage.jsx";
import ResourcesPage from "./pages/ResourcesPage.jsx";
import PathPage from "./pages/PathPage.jsx";
import QAPage from "./pages/QAPage.jsx";
import AgentChatPage from "./pages/AgentChatPage.jsx";

const { Header, Content } = Layout;

const items = [
  { key: "/agent", label: <Link to="/agent">智能助手</Link> },
  { key: "/profile", label: <Link to="/profile">画像构建</Link> },
  { key: "/path", label: <Link to="/path">学习路径</Link> },
  { key: "/resources", label: <Link to="/resources">资源生成</Link> },
  { key: "/qa", label: <Link to="/qa">智能答疑</Link> },
];

export default function App() {
  const { pathname } = useLocation();
  const selected = items.find((i) => pathname.startsWith(i.key))?.key || "/agent";
  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Header style={{ display: "flex", alignItems: "center", background: "#001529" }}>
        <div style={{ color: "#fff", fontSize: 18, fontWeight: 600, marginRight: 32 }}>
          多智能体个性化学习系统
        </div>
        <Menu theme="dark" mode="horizontal" selectedKeys={[selected]} items={items} style={{ flex: 1 }} />
      </Header>
      <Content className="ls-content">
        <Routes>
          <Route path="/" element={<Navigate to="/agent" replace />} />
          <Route path="/agent" element={<AgentChatPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/path" element={<PathPage />} />
          <Route path="/resources" element={<ResourcesPage />} />
          <Route path="/qa" element={<QAPage />} />
        </Routes>
      </Content>
    </Layout>
  );
}
