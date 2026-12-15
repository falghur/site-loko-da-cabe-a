const sections = {
  "": ["home", "Portal do aluno"],
  financeiro: ["financial", "Financeiro da família"],
  perfil: ["profile", "Minha conta"],
  notifications: ["notifications", "Notificações"],
} as const;

const studentSections = {
  "": ["profile", "Acesso escolar"],
  biblioteca: ["library", "Treinos e biblioteca"],
  progresso: ["progression", "Minha evolução"],
  frequencia: ["attendance", "Minha frequência"],
  horarios: ["schedule", "Minha agenda"],
  conquistas: ["achievements", "Desafios e conquistas"],
  eventos: ["events", "Eventos da escola"],
  carteirinha: ["card", "Minha carteirinha"],
  certificados: ["certificates", "Certificados"],
} as const;

export function portalRoute(url: URL) {
  if (url.origin !== window.location.origin || url.hash) return null;
  const match = /^\/portal(?:\/alunos\/([\w-]+))?(?:\/([a-z]+))?\/?$/.exec(url.pathname);
  if (!match) return null;
  const [, studentId, section = ""] = match;
  const routes = studentId ? studentSections : sections;
  const entry = Object.entries(routes).find(([path]) => path === section);
  if (!entry) return null;
  const [, [mode, title]] = entry;
  return { mode, title, studentId };
}
