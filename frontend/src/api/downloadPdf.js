import axiosInstance from './axios';

export const downloadPdf = async (url, filename) => {
  const response = await axiosInstance.get(url, {
    responseType: 'blob'
  });
  const type = response.headers['content-type'] || 'application/pdf';
  const blob = new Blob([response.data], { type });
  const link = document.createElement('a');
  link.href = window.URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(link.href);
};
