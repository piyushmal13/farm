import React from 'react';

export function Card({
  title,
  right,
  children
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="card">
      {(title || right) && (
        <div className="card-header">
          {title && <h2 className="card-title">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function KpiBox({
  label,
  value,
  sub,
  tone
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'ok' | 'warn' | 'danger';
}) {
  const color =
    tone === 'danger' ? 'var(--danger)' : tone === 'warn' ? 'var(--warn)' : tone === 'ok' ? 'var(--primary)' : undefined;
  return (
    <div className="kpi-box">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={color ? { color } : undefined}>
        {value}
      </div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

export function Badge({
  tone = 'ok',
  children
}: {
  tone?: 'ok' | 'warn' | 'danger' | 'info';
  children: React.ReactNode;
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

// Keep the lock on the form across re-renders while IndexedDB is committing.
export function submitOnce(save: (event: React.FormEvent<HTMLFormElement>) => Promise<void>) {
  return async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.dataset.saving) return;
    form.dataset.saving = 'true';
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      await save(event);
    } catch (error) {
      alert('Could not confirm save. Check the book before retrying. ' + (error instanceof Error ? error.message : ''));
    } finally {
      delete form.dataset.saving;
      if (button) button.disabled = false;
    }
  };
}
