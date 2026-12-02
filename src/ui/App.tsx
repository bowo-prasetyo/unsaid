import { useEffect } from 'react';
import { Home } from './Home';
import { Link } from './Link';
import { APP_NAME, pageMeta } from './meta';
import { registry } from './registry';
import { LicencesPage } from './LicencesPage';
import { homePath, licencesPath, parseRoute, usePathname, workflowPath } from './router';
import { ToolPage } from './ToolPage';
import { WorkflowPage } from './WorkflowPage';

export function App({ path }: { path?: string }) {
  const pathname = usePathname(path);
  const route = parseRoute(pathname);
  const tool = route.page === 'tool' ? registry.bySlugName(route.slug) : undefined;

  useEffect(() => {
    document.title = pageMeta(route).title;
  }, [pathname]);

  let page;
  if (route.page === 'home') page = <Home />;
  else if (route.page === 'workflow') page = <WorkflowPage />;
  else if (route.page === 'licences') page = <LicencesPage />;
  else if (tool) page = <ToolPage key={tool.id} tool={tool} />;
  else
    page = (
      <>
        <h1>Page not found</h1>
        <p>
          There is no tool at this address. <Link href={homePath()}>See all tools</Link>.
        </p>
      </>
    );

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <Link href={homePath()} className="brand">
          <svg aria-hidden="true" viewBox="0 0 32 32" width="26" height="26">
            <rect x="2" y="2" width="12" height="12" rx="3" fill="currentColor" />
            <rect x="18" y="2" width="12" height="12" rx="6" fill="currentColor" opacity=".55" />
            <rect x="2" y="18" width="12" height="12" rx="6" fill="currentColor" opacity=".55" />
            <rect x="18" y="18" width="12" height="12" rx="3" fill="currentColor" />
          </svg>
          {APP_NAME}
        </Link>
        <nav aria-label="Main">
          <Link href={homePath()} aria-current={route.page === 'home' ? 'page' : undefined}>
            Tools
          </Link>
          <Link href={workflowPath()} aria-current={route.page === 'workflow' ? 'page' : undefined}>
            Workflows
          </Link>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {page}
      </main>
      <footer className="site-footer">
        <p>Everything runs in your browser. Nothing you type is sent anywhere, and the tools keep working offline.</p>
        <p>
          Free software under the MPL-2.0: <a href="https://github.com/bowo-prasetyo/tools">source code</a> · <Link href={licencesPath()}>Licences</Link>. For files (PDFs, images, archives), see{' '}
          <a href="https://bowo-prasetyo.github.io/files/">Unsent</a>.
        </p>
      </footer>
    </>
  );
}
