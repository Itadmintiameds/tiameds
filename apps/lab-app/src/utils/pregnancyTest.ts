// Tests have no pregnancy flag in the backend, so a pregnancy test is recognised by its name
// (test or package): "... Pregnancy ..." or its abbreviation UPT.
export const isPregnancyTestName = (name: string) => /pregnan|\bupt\b/i.test(name);
