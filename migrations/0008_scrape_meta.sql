-- Scrape metadata: records how the article was obtained from a public URL.
ALTER TABLE articles ADD COLUMN scrape_meta TEXT;
