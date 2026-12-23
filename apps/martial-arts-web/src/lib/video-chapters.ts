export function videoChapters(markdown: string, videoNumber: number) {
  return markdown.split(/\r?\n/).flatMap(line=>{
    const tagged=line.match(/^\[V(\d+)\]\s+(.+)$/i);
    if(tagged&&Number(tagged[1])!==videoNumber)return [];
    const match=(tagged?.[2]??line).match(/^(\d{1,3}):([0-5]\d) +(.+)$/);
    return match?[match]:[];
  });
}
