export async function requestDocxDownload({ endpoint, body, filename }) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const result = await response.json().catch(() => ({
      error: "服务返回了无法解析的响应。",
    }));
    throw new Error(result.error || "转换失败。");
  }

  const blob = await response.blob();
  const responseFilename = response.headers.get("X-Doc-Kit-Filename");
  const downloadFilename = responseFilename ? decodeURIComponent(responseFilename) : filename;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadFilename;
  link.click();
  URL.revokeObjectURL(url);
}
