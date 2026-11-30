export function sharedTitleId(value: string | null) {
  return value && /^(?:anilist:|manga:|v)?[1-9][0-9]{0,9}$/.test(value) ? value : '';
}

export function titleLinkPath(id: string) {
  return sharedTitleId(id) ? `/search?title=${encodeURIComponent(id)}` : '';
}
