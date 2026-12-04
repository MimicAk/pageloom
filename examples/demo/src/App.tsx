import { useEffect, useState } from 'react';
import type { DocumentSummary } from '@mimicak/pageloom-core';
import { LoomPage, LoomProvider } from '@mimicak/pageloom-react';
import { LoomEditor } from '@mimicak/pageloom-editor';
import '@mimicak/pageloom-editor/styles.css';
import { AboutPage } from './pages/AboutPage';
import { dataSource, pageUrl, loom } from './loom.config';

/** The demo uses plain addresses instead of a router library to stay dependency-free. */
export function App() {
  const { pathname, search } = window.location;
  const params = new URLSearchParams(search);

  if (pathname === '/edit') {
    const pageKey = params.get('page') ?? 'home';
    return (
      <LoomEditor
        config={loom}
        dataSource={dataSource}
        pageKey={pageKey}
        previewUrl={pageUrl}
        onExit={() => window.location.assign(pageUrl(pageKey))}
      />
    );
  }

  // Draft content is shown when the address asks for it; visitors get the published page.
  const stage = params.has('draft') ? 'draft' : 'published';

  return (
    <LoomProvider config={loom} dataSource={dataSource} stage={stage}>
      {pathname === '/about' ? (
        <AboutPage />
      ) : pathname.startsWith('/p/') ? (
        <LoomPage
          pageKey={decodeURIComponent(pathname.slice(3))}
          fallback={<p className="demo-empty">This page has no published content yet.</p>}
        />
      ) : (
        <Home />
      )}
    </LoomProvider>
  );
}

function Home() {
  const [pages, setPages] = useState<DocumentSummary[]>([]);
  const [newKey, setNewKey] = useState('');

  useEffect(() => {
    dataSource.listDocuments().then(setPages, () => setPages([]));
  }, []);

  const keys = [...new Set(['home', 'about', ...pages.map((page) => page.key)])];

  return (
    <main className="demo-home">
      <h1>Pageloom demo</h1>
      <p>
        <strong>home</strong> is built entirely in the editor. <strong>about</strong> is a hand-written React page
        with editable text, an editable component and two regions for builder content.
      </p>
      <table>
        <thead>
          <tr>
            <th>Page</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => {
            const summary = pages.find((page) => page.key === key);
            return (
              <tr key={key}>
                <td>{key}</td>
                <td>
                  {!summary
                    ? 'Not saved yet'
                    : summary.hasUnpublishedChanges
                      ? 'Unpublished changes'
                      : 'Published'}
                </td>
                <td>
                  <a href={pageUrl(key)}>View</a> · <a href={`${pageUrl(key)}?draft`}>View draft</a> ·{' '}
                  <a href={`/edit?page=${encodeURIComponent(key)}`}>Edit</a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const key = newKey.trim().toLowerCase().replace(/[^a-z0-9/-]+/g, '-');
          if (key) window.location.assign(`/edit?page=${encodeURIComponent(key)}`);
        }}
      >
        <label>
          New page key{' '}
          <input value={newKey} onChange={(event) => setNewKey(event.target.value)} placeholder="landing" />
        </label>{' '}
        <button type="submit">Create and edit</button>
      </form>
    </main>
  );
}
