import type { ComponentProps } from "react";

export function Button({ className = "", type = "button", ...props }: ComponentProps<"button">) {
  return <button className={`button ${className}`} type={type} {...props} />;
}

export function Input(props: ComponentProps<"input">) {
  return <input className="input" {...props} />;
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
