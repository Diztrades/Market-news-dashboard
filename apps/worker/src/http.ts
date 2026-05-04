export async function getJson<T>(
  url: URL | string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(url, init);

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`HTTP ${response.status} for ${response.url}: ${body}`);
  }

  return (await response.json()) as T;
}

export async function postJson<T>(
  url: URL | string,
  body: unknown,
  init?: RequestInit
): Promise<T> {
  return getJson<T>(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {})
    },
    body: JSON.stringify(body),
    ...init
  });
}

export async function getText(
  url: URL | string,
  init?: RequestInit
): Promise<string> {
  const response = await fetch(url, init);

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`HTTP ${response.status} for ${response.url}: ${body}`);
  }

  return response.text();
}
