import { getLearningLibraryReadiness } from "../src/shared/health/runtime-status";

export const dynamic = "force-dynamic";

export default function Home() {
  const readiness = getLearningLibraryReadiness(process.env.TUTORAIL_SCHEMA_VERSION);

  return (
    <main className="workspace">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            T
          </span>
          <span>Tutorail</span>
        </div>
        <span className="environment-label">本机应用</span>
      </header>

      <section className="status-panel" aria-labelledby="page-title">
        <div className="status-eyebrow">
          <span className={readiness.ready ? "status-dot is-ready" : "status-dot"} aria-hidden="true" />
          <span>{readiness.ready ? "系统已就绪" : "正在检查本地数据"}</span>
        </div>

        <h1 id="page-title">{readiness.ready ? "本地学习库已准备好" : "正在连接本机服务"}</h1>
        <p className="intro-copy">
          {readiness.ready
            ? "桌面应用已连接本机服务，SQLite 学习库已初始化。"
            : "本机服务正在启动，学习库状态确认后会显示在这里。"}
        </p>

        <div className="runtime-details" aria-label="运行状态">
          <div className="detail-row">
            <div>
              <span className="detail-label">本机服务</span>
              <span className="detail-description">Electron 管理的应用服务</span>
            </div>
            <span className={readiness.ready ? "detail-value is-ready" : "detail-value"}>
              {readiness.ready ? "在线" : "检查中"}
            </span>
          </div>
          <div className="detail-row">
            <div>
              <span className="detail-label">SQLite 学习库</span>
              <span className="detail-description">本机持久化存储</span>
            </div>
            <span className={readiness.ready ? "detail-value is-ready" : "detail-value"}>
              {readiness.ready ? `迁移版本 ${readiness.schemaVersion}` : "初始化中"}
            </span>
          </div>
        </div>

        <p className="provider-note">本地启动与数据库验证无需配置模型 Provider。</p>
      </section>
    </main>
  );
}
