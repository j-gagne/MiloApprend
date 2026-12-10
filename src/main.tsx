import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { HatchingPreview } from './components/HatchingPreview';
import { LionRevealPreview } from './components/LionRevealPreview';
import { MonkeyRevealPreview } from './components/MonkeyRevealPreview';
import { EnvironmentRevealPreview } from './components/EnvironmentRevealPreview';
import './styles.css';
import { loadSchoolProgram } from './content/remote-program';
import { programCache } from './services/program-cache';
import { createContentService } from './content/service';
import { createContentRepository } from './content/repository';
import { reportStartupDiagnostics } from './services/content-diagnostics';

const root = ReactDOM.createRoot(document.getElementById('root')!);
const hatchingPreview = new URLSearchParams(window.location.search).get('preview') === 'hatching';
if (hatchingPreview) root.render(<React.StrictMode><HatchingPreview /></React.StrictMode>);
else if (new URLSearchParams(window.location.search).get('preview') === 'lion-reveal') root.render(<React.StrictMode><LionRevealPreview /></React.StrictMode>);
else if (new URLSearchParams(window.location.search).get('preview') === 'monkey-reveal') root.render(<React.StrictMode><MonkeyRevealPreview /></React.StrictMode>);
else if (new URLSearchParams(window.location.search).get('preview') === 'unicorn-reveal') root.render(<React.StrictMode><EnvironmentRevealPreview characterId="unicorn" /></React.StrictMode>);
else if (new URLSearchParams(window.location.search).get('preview') === 'rabbit-reveal') root.render(<React.StrictMode><EnvironmentRevealPreview characterId="rabbit" /></React.StrictMode>);
else if (new URLSearchParams(window.location.search).get('preview') === 'tiger-reveal') root.render(<React.StrictMode><EnvironmentRevealPreview characterId="tiger" /></React.StrictMode>);
else {
  root.render(<main className="home-screen"><p role="status">Un petit instant…</p></main>);
  void loadSchoolProgram({ cache: programCache }).then(programLoad => {
    const baseProgram = programLoad.program;
    reportStartupDiagnostics(createContentService(createContentRepository(baseProgram)).validate(), import.meta.env.DEV);
    root.render(<React.StrictMode><App baseProgram={baseProgram} initialLoad={programLoad} readingPreview={new URLSearchParams(window.location.search).get('preview') === 'reading'} /></React.StrictMode>);
  });
}
