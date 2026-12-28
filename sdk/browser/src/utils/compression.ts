export async function tryCompress(data: string): Promise<Blob | string> {
  // Use CompressionStream if available (modern browsers)
  if ('CompressionStream' in window && data.length > 1024) {
    try {
      const stream = new Blob([data]).stream();
      const compressedStream = stream.pipeThrough(new CompressionStream('gzip'));
      return await new Response(compressedStream).blob();
    } catch {
      return data;
    }
  }
  return data;
}
