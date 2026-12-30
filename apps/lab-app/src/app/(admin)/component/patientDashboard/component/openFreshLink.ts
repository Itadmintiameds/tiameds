import { toast } from 'react-toastify';

// The links are signed and expire, so fetch a fresh one on each click. The tab is opened before the
// request, otherwise the browser blocks it as a pop-up.
export const openFreshLink = async (getUrl: () => Promise<string | null | undefined>) => {
  const tab = window.open('', '_blank');
  try {
    const url = await getUrl();
    if (!url) throw new Error('The document is no longer available.');
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    }
  } catch (error) {
    tab?.close();
    toast.error((error as Error).message);
  }
};
