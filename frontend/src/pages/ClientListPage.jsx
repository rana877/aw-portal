import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axiosInstance from '../api/axios';
import { UserPlus, Eye, Edit3, ShieldAlert, CheckCircle, Clock, AlertTriangle, Calendar } from 'lucide-react';
import { toast } from 'react-hot-toast';

const ClientListPage = () => {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchClients = async () => {
      try {
        const response = await axiosInstance.get('/clients');
        setClients(response.data);
      } catch (err) {
        console.error("Failed to load clients", err);
        toast.error("Failed to retrieve client index.");
      } finally {
        setLoading(false);
      }
    };
    fetchClients();
  }, []);

  const getReportStatusBadge = (days, lastReportDate) => {
    if (!lastReportDate) {
      return (
        <span className="inline-flex items-center space-x-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 border border-red-200">
          <ShieldAlert className="h-3 w-3" />
          <span>No Reports</span>
        </span>
      );
    }
    if (days > 90) {
      return (
        <span className="inline-flex items-center space-x-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 border border-red-200 animate-pulse">
          <AlertTriangle className="h-3 w-3 text-red-650" />
          <span>Overdue ({days}d)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center space-x-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-150">
        <CheckCircle className="h-3 w-3 text-emerald-600" />
        <span>Current ({days}d ago)</span>
      </span>
    );
  };

  const handleStartReport = async (clientId) => {
    const reportToast = toast.loading("Initializing quarterly report draft...");
    try {
      const response = await axiosInstance.post(`/reports/start/${clientId}`);
      toast.success("Quarterly report initialized! Redirecting...", { id: reportToast });
      const newReportId = response.data.report_id;
      navigate(`/clients/${clientId}/report/new`, { state: { reportId: newReportId } });
    } catch (err) {
      console.error(err);
      const detail = err.response?.data?.detail;
      toast.error(typeof detail === 'string' ? detail : "Failed to initialize quarterly report.", { id: reportToast });
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
      
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-4 sm:space-y-0 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 font-heading">
            Clients
          </h1>
          <p className="mt-1 text-sm text-slate-500 font-medium">
            Manage client profiles, linked financial accounts, and quarterly cash flow systems.
          </p>
        </div>
        <Link
          to="/clients/new"
          className="inline-flex items-center space-x-2 rounded-lg bg-primary py-2 px-4 text-sm font-semibold text-white shadow-sm transition-premium hover:bg-blue-brand-hover"
        >
          <UserPlus className="h-4.5 w-4.5" />
          <span>Add New Client</span>
        </Link>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="flex min-h-[400px] items-center justify-center">
          <div className="flex flex-col items-center space-y-4">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
            <p className="text-sm font-medium text-slate-500">Loading client registry...</p>
          </div>
        </div>
      ) : clients.length === 0 ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl bg-white border border-dashed border-slate-300 p-12 text-center mt-8">
          <UserPlus className="h-10 w-10 text-slate-400 mb-4" />
          <h3 className="text-lg font-bold text-slate-900">No Clients Registered</h3>
          <p className="mt-1 text-sm text-slate-500 max-w-sm">
            Begin by adding your first financial planning client to seed active accounts and start reports.
          </p>
          <Link
            to="/clients/new"
            className="mt-4 inline-flex items-center space-x-2 rounded-lg bg-primary py-2 px-4 text-sm font-semibold text-white shadow-sm transition-premium hover:bg-blue-brand-hover"
          >
            Add New Client
          </Link>
        </div>
      ) : (
        <div className="mt-8 overflow-hidden rounded-2xl bg-white shadow-md border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50 text-left">
              <tr>
                <th className="px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Primary Client / Spouse
                </th>
                <th className="px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Accounts
                </th>
                <th className="px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Report Status
                </th>
                <th className="px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Private Reserve Target
                </th>
                <th className="px-6 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-slate-500">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {clients.map((client) => (
                <tr key={client.id} className="hover:bg-slate-50 transition-premium">
                  {/* Name column */}
                  <td className="whitespace-nowrap px-6 py-4.5">
                    <div className="flex flex-col">
                      <span className="font-semibold text-slate-900 text-sm">
                        {client.full_name}
                      </span>
                      {client.spouse_name ? (
                        <span className="text-xs text-slate-500 mt-0.5">
                          Spouse: {client.spouse_name}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400 mt-0.5 italic">
                          Single Filer
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Accounts count */}
                  <td className="whitespace-nowrap px-6 py-4.5 text-sm text-slate-700">
                    <span className="font-semibold">{client.total_accounts_count}</span>{' '}
                    {client.total_accounts_count === 1 ? 'account' : 'accounts'}
                  </td>

                  {/* Report Status */}
                  <td className="whitespace-nowrap px-6 py-4.5 text-sm">
                    {getReportStatusBadge(client.days_since_last_report, client.last_report_date)}
                  </td>

                  {/* Target Amount */}
                  <td className="whitespace-nowrap px-6 py-4.5 text-sm font-semibold text-primary">
                    ${client.private_reserve_target.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </td>

                  {/* Action items */}
                  <td className="whitespace-nowrap px-6 py-4.5 text-right text-sm">
                    <div className="flex items-center justify-end space-x-2">
                      <Link
                        to={`/clients/${client.id}`}
                        className="inline-flex items-center space-x-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-100 hover:text-slate-900"
                        title="View profile & accounts"
                      >
                        <Eye className="h-3.5 w-3.5 text-primary" />
                        <span>View</span>
                      </Link>
                      <button
                        onClick={() => handleStartReport(client.id)}
                        className="inline-flex items-center space-x-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-100 hover:text-slate-900"
                        title="Initialize a new report"
                      >
                        <Calendar className="h-3.5 w-3.5 text-teal-650" />
                        <span>Generate Report</span>
                      </button>
                      <Link
                        to={`/clients/${client.id}/edit`}
                        className="inline-flex items-center space-x-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-100 hover:text-slate-900"
                        title="Edit profile data"
                      >
                        <Edit3 className="h-3.5 w-3.5 text-slate-500" />
                        <span>Edit</span>
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      
    </div>
  );
};

export default ClientListPage;
