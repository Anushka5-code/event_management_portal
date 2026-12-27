import { useState } from 'react';

function apply(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark);
}

// Use the saved choice as soon as the app loads.
apply(localStorage.getItem('theme') === 'dark');

export default function ThemeToggle() {
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark');

  function toggle() {
    apply(!dark);
    localStorage.setItem('theme', dark ? 'light' : 'dark');
    setDark(!dark);
  }

  return (
    <button onClick={toggle} className="float-left border rounded px-3 py-1 text-sm">
      {dark ? '☀️ Light' : '🌙 Dark'}
    </button>
  );
}