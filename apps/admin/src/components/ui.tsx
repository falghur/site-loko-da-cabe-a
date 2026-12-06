import type { ComponentProps, ReactNode } from "react";

export function Button({ className = "", type = "button", ...props }: ComponentProps<"button">) {
  return <button className={`button ${className}`} type={type} {...props} />;
}

export function Input({ className = "", ...props }: ComponentProps<"input">) {
  return <input className={`input ${className}`} {...props} />;
}

export function Select({ className = "", ...props }: ComponentProps<"select">) {
  return <select className={`input ${className}`} {...props} />;
}

export function Textarea({ className = "", ...props }: ComponentProps<"textarea">) {
  return <textarea className={`input ${className}`} {...props} />;
}

export function PageHeading({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="admin-page-heading">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {actions && <div className="admin-page-actions">{actions}</div>}
  </header>;
}

export function Panel({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`panel ${className}`} {...props} />;
}

export function Feedback({ title, children, error = false }: {
  title: string; children?: React.ReactNode; error?: boolean;
}) {
  return (
    <Panel className="feedback" role={error ? "alert" : undefined}>
      <h1>{title}</h1>
      {children}
    </Panel>
  );
}

export function Loading({ children }: { children: React.ReactNode }) {
  return <p className="loading" role="status">{children}</p>;
}
