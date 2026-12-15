// One JPEG per physical card face. Only fixed PDF operators and byte lengths
// are serialized here, never student text or account identifiers.
export async function savePass(faces: HTMLCanvasElement[]) {
  const width = (85.60 * 72 / 25.4).toFixed(4);
  const height = (53.98 * 72 / 25.4).toFixed(4);
  const parts: Blob[] = [];
  const offsets = [0];
  let length = 0;
  const write = (value: string | Blob) => {
    const part = typeof value === "string" ? new Blob([value]) : value;
    length += part.size;
    parts.push(part);
  };
  const object = (body: string, stream?: Blob) => {
    const id = offsets.length;
    offsets.push(length);
    write(`${id} 0 obj\n<< ${body}${stream ? " /Length " + stream.size : ""} >>\n`);
    if (stream) {
      write("stream\n");
      write(stream);
      write("\nendstream\n");
    }
    write("endobj\n");
  };
  write("%PDF-1.4\n%âãÏÓ\n");
  object("/Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >>");
  const kids = faces.map((_,i) => `${3 + i*3} 0 R`).join(" ");
  object(`/Type /Pages /Count ${faces.length} /Kids [${kids}]`);
  for (const face of faces) {
    const jpeg = await new Promise<Blob | null>(resolve => face.toBlob(resolve, "image/jpeg", 0.98));
    if (!jpeg || jpeg.type !== "image/jpeg") throw new Error("Falha ao gerar a imagem.");
    const page = offsets.length;
    object(`/Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Face ${page+1} 0 R >> >> /Contents ${page+2} 0 R`);
    object(`/Type /XObject /Subtype /Image /Width ${face.width} /Height ${face.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, jpeg);
    object("", new Blob([`q ${width} 0 0 ${height} 0 0 cm /Face Do Q`]));
  }
  const xref = length;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f\r\n`);
  for (const offset of offsets.slice(1)) write(`${String(offset).padStart(10,"0")} 00000 n\r\n`);
  write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(parts, {type:"application/pdf"}));
  link.download = "carteirinha.pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
