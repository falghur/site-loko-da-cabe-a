export function browserPhoto(source: string, variant: "main" | "medium" | "thumb") {
  const match = /^\/public\/automotive\/vehicles\/([0-9a-f-]{36})\/photos\/([0-9a-f-]{36})\/(?:main|medium|thumb)\?organization=[0-9a-f-]{36}$/i.exec(source);
  return match ? `/media/veiculos/${match[1]}/${match[2]}/${variant}` : undefined;
}
