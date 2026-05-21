import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import axiosInstance from '../api/axios';
import { downloadPdf } from '../api/downloadPdf';
import { 
  ArrowLeft, 
  Download, 
  FileText, 
  Archive, 
  RefreshCw, 
  Trash2, 
  Calendar, 
  ShieldAlert, 
  CheckCircle, 
  Clock, 
  Sparkles,
  ExternalLink
} from 'lucide-react';
import { toast } from 'react-hot-toast';

const ReportHistoryPage = () => {
  const { id: clientId } = useParams();
  const navigate = useNavigate();
  const [client, setClient] = useState(null);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [regeneratingId, setRegeneratingId] = useState(null);

  // Fetch client and reports list
  const fetchData = async () => {
    try {
      const [clientRes, reportsRes] = await Promise.all([
        axiosInstance.get(`/clients/${clientId}`),
        axiosInstance.get(`/clients/${clientId}/reports`)
      ]);
      setClient(clientRes.data);
      // Sort reports by year desc, quarter desc, id desc
      const sortedReports = reportsRes.data.sort((a, b) => {
        if (b.year !== a.year) return b.year - a.year;
        if (b.quarter !== a.quarter) return b.quarter - a.quarter;
        return b.id - a.id;
      });
      setReports(sortedReports);
    } catch (err) {
      console.error("Failed to load report history data", err);
      toast.error("Failed to fetch client report history registry.");
      navigate(`/clients/${clientId}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [clientId]);

  // Handle draft deletion
  const handleDeleteDraft = async (reportId, e) => {
    e.preventDefault();
    if (!window.confirm("Are you sure you want to delete this draft quarterly report? This action is permanent and cannot be undone.")) {
      return;
    }

    setDeletingId(reportId);
    const deleteToast = toast.loading("Purging report draft...");

    try {
      await axiosInstance.delete(`/reports/${reportId}`);
      toast.success("Quarterly report draft deleted.", { id: deleteToast });
      setReports((prev) => prev.filter((r) => r.id !== reportId));
    } catch (err) {
      console.error(err);
      toast.error("Failed to delete report draft.", { id: deleteToast });
    } finally {
      setDeletingId(null);
    }
  };

  // Download files helper
  const triggerDownload = async (event, reportId, endpoint, defaultFilename) => {
    event?.preventDefault();
    const downloadUrl = `${axiosInstance.defaults.baseURL}/reports/${reportId}/download/${endpoint}`;

    try {
      await downloadPdf(downloadUrl, defaultFilename);
      toast.success("Download started successfully.");
    } catch (err) {
      console.error("Download failed", err);
      toast.error("Failed to download report file. Please try again.");
    }
  };

  // Force re-download / regeneration
  const triggerRedownload = async (reportId, clientName, quarter, year) => {
    setRegeneratingId(reportId);
    const regenToast = toast.loading("Clearing PDF caches & regenerating vector components...");
    
    try {
      const downloadUrl = `${axiosInstance.defaults.baseURL}/clients/${clientId}/reports/${reportId}/redownload`;
      await downloadPdf(downloadUrl, `${clientName}_Reports_Q${quarter}_${year}.zip`);
      toast.success("Fresh consolidated archive regenerated and streamed!", { id: regenToast });
    } catch (err) {
      console.error(err);
      toast.error("Failed to force regenerate report files.", { id: regenToast });
    } finally {
      setRegeneratingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex flex-col items-center space-y-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
          <p className="text-sm font-medium text-slate-500">Retrieving report ledger...</p>
        </div>
      </div>
    );
  }

  const cleanClientName = `${client.full_name}`.replace(/\s+/g, '');

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Breadcrumb Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0 pb-6 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <Link
            to={`/clients/${clientId}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white shadow-sm hover:bg-slate-50 text-slate-600 transition-premium"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-heading">
              Quarterly Report History
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Historical ledger of Simple Automated Cash Flow Systems & Asset Charts for {client.full_name}.
            </p>
          </div>
        </div>

        <button
          onClick={async () => {
            const reportToast = toast.loading("Initializing new quarterly report draft...");
            try {
              const response = await axiosInstance.post(`/reports/start/${clientId}`);
              toast.success("Quarterly report draft initialized!", { id: reportToast });
              navigate(`/clients/${clientId}/report/new`, { state: { reportId: response.data.report_id } });
            } catch (err) {
              console.error(err);
              const detail = err.response?.data?.detail;
              toast.error(typeof detail === 'string' ? detail : "Failed to initialize new report draft.", { id: reportToast });
            }
          }}
          className="inline-flex items-center space-x-2 rounded-lg bg-primary py-2 px-4 text-sm font-semibold text-white shadow-sm transition-premium hover:bg-blue-brand-hover"
        >
          <Calendar className="h-4.5 w-4.5" />
          <span>New Report Draft</span>
        </button>
      </div>

      {/* Main Reports Index */}
      {reports.length === 0 ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl bg-white border border-dashed border-slate-350 p-12 text-center">
          <FileText className="h-10 w-10 text-slate-400 mb-4" />
          <h3 className="text-lg font-bold text-slate-900">No Past Reports Generated</h3>
          <p className="mt-1 text-sm text-slate-500 max-w-sm">
            There are no saved draft or finalized quarterly reports associated with this client profile.
          </p>
          <button
            onClick={async () => {
              const reportToast = toast.loading("Initializing quarterly report draft...");
              try {
                const response = await axiosInstance.post(`/reports/start/${clientId}`);
                toast.success("Quarterly report initialized!", { id: reportToast });
                navigate(`/clients/${clientId}/report/new`, { state: { reportId: response.data.report_id } });
              } catch (err) {
                console.error(err);
                toast.error("Failed to start new report draft.", { id: reportToast });
              }
            }}
            className="mt-4 inline-flex items-center space-x-2 rounded-lg bg-primary py-2 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-brand-hover transition-premium"
          >
            Start First Report
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {reports.map((report) => {
            const isDraft = report.status === 'draft';
            return (
              <div 
                key={report.id} 
                className={`rounded-2xl border bg-white p-6 shadow-sm transition-premium hover:shadow-md ${
                  isDraft ? 'border-amber-200' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                  
                  {/* Info block */}
                  <div className="space-y-2.5">
                    <div className="flex items-center space-x-3 flex-wrap gap-y-2">
                      <span className="text-lg font-extrabold text-slate-900 font-heading">
                        Q{report.quarter} - {report.year} Report
                      </span>
                      
                      {/* Status Badges */}
                      {isDraft ? (
                        <span className="inline-flex items-center space-x-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 border border-amber-150">
                          <Clock className="h-3 w-3 animate-pulse text-amber-500" />
                          <span>Draft In-Progress</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-150">
                          <CheckCircle className="h-3 w-3 text-emerald-500" />
                          <span>Finalized & Compiled</span>
                        </span>
                      )}
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                      <span className="flex items-center space-x-1">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>Date Initiated: {new Date(report.report_date).toLocaleDateString()}</span>
                      </span>
                      <span className="text-slate-300 hidden sm:inline">|</span>
                      <span>Report Ref ID: #{report.id}</span>
                    </div>
                  </div>

                  {/* Actions Column */}
                  <div className="flex flex-wrap items-center gap-2 lg:self-center">
                    {isDraft ? (
                      <>
                        <button
                          onClick={() => navigate(`/clients/${clientId}/report/new`, { state: { reportId: report.id } })}
                          className="inline-flex items-center space-x-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-600 transition-premium"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Resume Drafting</span>
                        </button>
                        
                        <button
                          onClick={(e) => handleDeleteDraft(report.id, e)}
                          disabled={deletingId === report.id}
                          className="inline-flex items-center space-x-1.5 rounded-lg border border-red-250 bg-red-50 px-3 py-2 text-xs font-bold text-red-650 shadow-sm hover:bg-red-100 hover:text-red-700 transition-premium disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Draft</span>
                        </button>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Download Individual PDFs */}
                        <button
                          type="button"
                          onClick={(e) => triggerDownload(e, report.id, 'sacs', `${cleanClientName}_SACS_Q${report.quarter}_${report.year}.pdf`)}
                          className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-100 transition-premium"
                          title="Stream emergency reserve and cash flow sheet"
                        >
                          <FileText className="h-3.5 w-3.5 text-primary" />
                          <span>Download SACS</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => triggerDownload(e, report.id, 'tcc', `${cleanClientName}_TCC_Q${report.quarter}_${report.year}.pdf`)}
                          className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-100 transition-premium"
                          title="Stream trust real estate and asset quadrant sheet"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-teal-600" />
                          <span>Download TCC</span>
                        </button>

                        {/* Zip consolidator */}
                        <button
                          type="button"
                          onClick={(e) => triggerDownload(e, report.id, 'both', `${cleanClientName}_Reports_Q${report.quarter}_${report.year}.zip`)}
                          className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-100 transition-premium"
                          title="Stream ZIP archive with both files"
                        >
                          <Archive className="h-3.5 w-3.5 text-emerald-600" />
                          <span>ZIP Package</span>
                        </button>

                        {/* Force refresh */}
                        <button
                          onClick={() => triggerRedownload(report.id, cleanClientName, report.quarter, report.year)}
                          disabled={regeneratingId === report.id}
                          className="inline-flex items-center space-x-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-brand-hover transition-premium disabled:bg-slate-350"
                          title="Regenerate PDFs from database on-the-fly"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${regeneratingId === report.id ? 'animate-spin' : ''}`} />
                          <span>Force Recompile (ZIP)</span>
                        </button>
                      </div>
                    )}
                  </div>

                </div>
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
};

export default ReportHistoryPage;
