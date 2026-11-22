import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Markdown } from "../../../components/Markdown";
import { ThemeToggle } from "../../../components/ThemeToggle";
import { getAllPosts, getPostBySlug } from "../../../lib/posts";

export function generateStaticParams() {
  const posts = getAllPosts();
  return posts.length > 0 ? posts.map((post) => ({ slug: post.slug })) : [{ slug: "_empty" }];
}
export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) return {};
  return { title: post.title, description: post.description };
}

export default async function NotePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) notFound();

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
            <Link className="back-link" href="/">← 返回目录</Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="article-shell">
        <article>
          <header className="article-header">
            <div className="article-kicker">
              <span className="pill accent">{post.category}</span>
              <time dateTime={post.date}>{post.date.replaceAll("-", ".")}</time>
              <span>·</span>
              <span>{post.readingTime} 分钟阅读</span>
            </div>
            <h1 className="article-title">{post.title}</h1>
            <p className="article-description">{post.description}</p>
          </header>
          <Markdown source={post.content} />
        </article>

        <footer className="article-footer">
          <Link className="back-link" href="/">← 继续浏览全部笔记</Link>
          <a className="back-link" href="https://www.qydu.top/">个人主页 ↗</a>
        </footer>
      </main>
    </>
  );
}
