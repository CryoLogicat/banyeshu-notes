import Link from "next/link";
import { ThemeToggle } from "../components/ThemeToggle";
import { getAllPosts } from "../lib/posts";

export default function Home() {
  const posts = getAllPosts();
  const categories = Array.from(
    posts.reduce((counts, post) => {
      counts.set(post.category, (counts.get(post.category) ?? 0) + 1);
      return counts;
    }, new Map<string, number>()),
  );

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <Link className="brand" href="/" aria-label="半页书首页">
            <span className="brand-mark" aria-hidden="true">半</span>
            <span>半页书</span>
            <span className="brand-sub">Half a Page</span>
          </Link>

          <div className="nav-right">
            <nav className="nav" aria-label="主导航">
              <a href="#notes">笔记</a>
              <a href="#categories">分类</a>
              <a href="#about">关于</a>
              <Link href="/write">写文章</Link>
              <a className="home-link" href="https://www.qydu.top/">个人主页 ↗</a>
            </nav>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="site-shell">
        <section className="hero">
          <div className="hero-main">
            <span className="pill accent">PERSONAL KNOWLEDGE LOG · 2026</span>
            <h1>
              半页书<span>Half a Page</span>
            </h1>
            <p className="subtitle">把学过的东西，写成可以返回的路。</p>
          </div>

          <aside className="hero-stats" aria-label="站点统计">
            <div className="stat-box">
              <strong>{String(posts.length).padStart(2, "0")}</strong>
              <span>PUBLISHED NOTES</span>
            </div>
            <div className="stat-box">
              <strong>{String(categories.length).padStart(2, "0")}</strong>
              <span>CATEGORIES</span>
            </div>
          </aside>
        </section>

        <div className="content-grid">
          <section id="notes">
            <div className="section-head">
              <h2 className="section-title">最近笔记</h2>
              <span className="section-kicker">01 / NOTES</span>
            </div>

            <div className="notes-list">
              {posts.map((post, index) => (
                <Link className="note-card" href={`/notes/${post.slug}`} key={post.slug}>
                  <div>
                    <div className="note-meta-row">
                      <span className="pill accent">{post.category}</span>
                      <span>#{String(posts.length - index).padStart(2, "0")}</span>
                      <time dateTime={post.date}>{post.date.replaceAll("-", ".")}</time>
                      <span>·</span>
                      <span>{post.readingTime} 分钟阅读</span>
                    </div>
                    <h3>{post.title}</h3>
                    <p>{post.description}</p>
                  </div>
                  <span className="note-arrow" aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          </section>

          <aside className="sidebar">
            <section id="categories">
              <div className="section-head">
                <h2 className="section-title">分类</h2>
                <span className="section-kicker">02 / TAGS</span>
              </div>
              <div className="side-card">
                <div className="tag-list">
                  {categories.map(([name, count]) => (
                    <span className="tag" key={name}>
                      {name}
                      <em>{String(count).padStart(2, "0")}</em>
                    </span>
                  ))}
                </div>
              </div>
            </section>

            <section id="about">
              <div className="section-head">
                <h2 className="section-title">关于博客</h2>
                <span className="section-kicker">03 / ABOUT</span>
              </div>
              <div className="side-card about-card">
                <p>
                  这里记录人工智能、大语言模型、工具和编程的学习笔记。不追求面面俱到，只把真正理解过的东西留下来。
                </p>
                <div className="signature">— 杜群瑶 (CryoLogicat)</div>
              </div>
            </section>
          </aside>
        </div>

        <footer className="footer">
          <span>© 2026 半页书 · 杜群瑶 (CryoLogicat)</span>
          <a href="https://www.qydu.top/">返回个人主页 ↗</a>
        </footer>
      </main>
    </>
  );
}
