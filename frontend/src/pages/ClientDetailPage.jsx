import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import axiosInstance from '../api/axios';
import { ArrowLeft, Edit, Plus, Trash2, Calendar, FileText, PiggyBank, PlusCircle, Check, X, CreditCard } from 'lucide-react';
import { toast } from 'react-hot-toast';

const ClientDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [client, setClient] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // Inline account form states
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [accountFormData, setAccountFormData] = useState({
    account_type: 'retirement',
    account_subtype: '',
    owner: 'client1',
    account_last4: '',
    interest_rate: '',
    is_active: true
  });
  const [submittingAccount, setSubmittingAccount] = useState(false);

  const fetchClientDetails = async () => {
    try {
      const response = await axiosInstance.get(`/clients/${id}`);
      setClient(response.data);
    } catch (err) {
      console.error("Failed to load client details", err);
      toast.error("Failed to retrieve client profile.");
      navigate('/clients');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClientDetails();
  }, [id]);

  const handleAccountChange = (e) => {
    const { name, value } = e.target;
    setAccountFormData((prev) => ({
      ...prev,
      [name]: name === 'interest_rate' ? (value === '' ? '' : Number(value)) : value
    }));
  };

  const handleAddAccountSubmit = async (e) => {
    e.preventDefault();
    if (!accountFormData.account_subtype) {
      toast.error("Please enter an account subtype (e.g. IRA, Brokerage).");
      return;
    }

    setSubmittingAccount(true);
    const toastId = toast.loading("Adding account...");

    const payload = {
      ...accountFormData,
      account_last4: accountFormData.account_last4 || null,
      interest_rate: accountFormData.interest_rate !== '' ? Number(accountFormData.interest_rate) : null
    };

    try {
      await axiosInstance.post(`/clients/${id}/accounts`, payload);
      toast.success("Account successfully linked.", { id: toastId });
      setShowAddAccount(false);
      setAccountFormData({
        account_type: 'retirement',
        account_subtype: '',
        owner: 'client1',
        account_last4: '',
        interest_rate: '',
        is_active: true
      });
      fetchClientDetails();
    } catch (err) {
      console.error(err);
      toast.error("Failed to link account.", { id: toastId });
    } finally {
      setSubmittingAccount(false);
    }
  };

  const handleDeleteAccount = async (accountId) => {
    if (window.confirm("Are you sure you want to delete this account? This action removes the account connection.")) {
      const deleteToast = toast.loading("Deleting account...");
      try {
        await axiosInstance.delete(`/clients/${id}/accounts/${accountId}`);
        toast.success("Account successfully unlinked.", { id: deleteToast });
        fetchClientDetails();
      } catch (err) {
        console.error(err);
        toast.error("Failed to unlink account.", { id: deleteToast });
      }
    }
  };

  const handleStartReport = async () => {
    console.log('[handleStartReport] clicked, client_id:', id);
    const reportToast = toast.loading("Initializing quarterly report draft...");
    try {
      const response = await axiosInstance.post(`/reports/start/${id}`);
      console.log('[handleStartReport] API response:', response.data);
      const newReportId = response.data.report_id;
      toast.success("Quarterly report initialized! Redirecting...", { id: reportToast });
      navigate(`/clients/${id}/report/new`, { state: { reportId: newReportId } });
    } catch (err) {
      console.error('[handleStartReport] error:', err);
      const detail = err.response?.data?.detail;
      toast.error(
        typeof detail === 'string' ? detail : "Failed to initialize quarterly report. Check console for details.",
        { id: reportToast }
      );
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex flex-col items-center space-y-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
          <p className="text-sm font-medium text-slate-500">Loading client dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Top action breadcrumbs */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0 pb-6 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <Link
            to="/clients"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white shadow-sm hover:bg-slate-50 text-slate-600 transition-premium"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-heading">
              Client Advisor Console
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Summarizing profile metrics and balances for {client.full_name}.
            </p>
          </div>
        </div>
        
        {/* Core Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/clients/${id}/edit`}
            className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-50"
          >
            <Edit className="h-4 w-4" />
            <span>Edit Client</span>
          </Link>
          <button
            onClick={handleStartReport}
            className="inline-flex items-center space-x-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white shadow-sm transition-premium hover:bg-blue-brand-hover"
          >
            <Calendar className="h-4 w-4" />
            <span>Generate New Report</span>
          </button>
          <Link
            to={`/clients/${id}/reports`}
            className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-50"
          >
            <FileText className="h-4 w-4" />
            <span>View Report History</span>
          </Link>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="rounded-xl bg-white p-5 border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Monthly take-home salary</p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            ${Number(client.monthly_salary).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div className="rounded-xl bg-white p-5 border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Monthly expense budget</p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 text-red-outflow-dark">
            ${Number(client.monthly_expense_budget).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div className="rounded-xl bg-white p-5 border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Agreed safety floor</p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            ${Number(client.floor_amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div className="rounded-xl bg-blue-brand-light p-5 border border-blue-200 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-brand-dark">Reserve targets limit</p>
          <p className="mt-2 text-2xl font-extrabold text-primary">
            ${Number(client.private_reserve_target).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
        </div>
      </div>

      {/* Grid: Profiles and Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Side Column: Profile Card details */}
        <div className="lg:col-span-1 space-y-6">
          {/* Client Info Card */}
          <div className="rounded-2xl bg-white p-6 border border-slate-200 shadow-md space-y-4">
            <h3 className="text-md font-bold text-slate-900 border-b border-slate-100 pb-3 font-heading">
              Client Info Card
            </h3>
            
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-xs font-semibold text-slate-400 uppercase">Primary Client 1</dt>
                <dd className="font-semibold text-slate-950 mt-0.5">{client.full_name}</dd>
                <dd className="text-xs text-slate-500 mt-0.5">
                  DOB: {new Date(client.client1_dob).toLocaleDateString()} (Age: {client.client1_age}y)
                </dd>
                <dd className="text-xs text-slate-500">SSN (Last 4): {client.client1_ssn_last4}</dd>
              </div>

              {client.spouse_name && (
                <div className="border-t border-slate-100 pt-3">
                  <dt className="text-xs font-semibold text-slate-400 uppercase">Spouse Client 2</dt>
                  <dd className="font-semibold text-slate-950 mt-0.5">{client.spouse_name}</dd>
                  <dd className="text-xs text-slate-500 mt-0.5">
                    DOB: {new Date(client.client2_dob).toLocaleDateString()} (Age: {client.client2_age}y)
                  </dd>
                  <dd className="text-xs text-slate-500">SSN (Last 4): {client.client2_ssn_last4}</dd>
                </div>
              )}

              {client.property_address && (
                <div className="border-t border-slate-100 pt-3">
                  <dt className="text-xs font-semibold text-slate-400 uppercase">Trust Real Estate</dt>
                  <dd className="font-medium text-slate-700 mt-0.5 leading-relaxed">{client.property_address}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* Action Console Card */}
          <div className="rounded-2xl bg-white p-6 border border-slate-200 shadow-md space-y-4">
            <h3 className="text-md font-bold text-slate-900 border-b border-slate-100 pb-3 font-heading">
              Report Actions
            </h3>
            <div className="space-y-3">
              <button
                onClick={handleStartReport}
                className="w-full inline-flex items-center justify-center space-x-2 rounded-xl bg-primary py-3 px-4 text-sm font-bold text-white shadow transition-premium hover:bg-blue-brand-hover"
              >
                <Calendar className="h-4 w-4" />
                <span>Generate New Report</span>
              </button>
              <Link
                to={`/clients/${id}/reports`}
                className="w-full inline-flex items-center justify-center space-x-2 rounded-xl border border-slate-200 bg-white py-2.5 px-4 text-sm font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-50"
              >
                <FileText className="h-4 w-4" />
                <span>View Report History</span>
              </Link>
              <Link
                to={`/clients/${id}/edit`}
                className="w-full inline-flex items-center justify-center space-x-2 rounded-xl border border-slate-200 bg-white py-2.5 px-4 text-sm font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-50"
              >
                <Edit className="h-4 w-4" />
                <span>Edit Client</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Right Side Column: Accounts Registry */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl bg-white p-6 border border-slate-200 shadow-md">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-md font-bold text-slate-900 font-heading">
                  Linked Accounts Registry
                </h3>
                <p className="text-xs text-slate-400">Total accounts: {client.accounts.length}</p>
              </div>
              <button
                onClick={() => setShowAddAccount(!showAddAccount)}
                className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-100"
              >
                {showAddAccount ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{showAddAccount ? 'Close' : 'Link Account'}</span>
              </button>
            </div>

            {/* Inline Add Account Form */}
            {showAddAccount && (
              <form onSubmit={handleAddAccountSubmit} className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Register Financial Account Connection</h4>
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase">Account Type</label>
                    <select
                      name="account_type"
                      value={accountFormData.account_type}
                      onChange={handleAccountChange}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    >
                      <option value="retirement">Retirement</option>
                      <option value="non_retirement">Non-Retirement</option>
                      <option value="trust">Trust</option>
                      <option value="liability">Liability</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase">Subtype (e.g. IRA, 401K)</label>
                    <input
                      type="text"
                      name="account_subtype"
                      required
                      placeholder="e.g. Roth IRA, Schwab, Visa"
                      value={accountFormData.account_subtype}
                      onChange={handleAccountChange}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase">Account Owner</label>
                    <select
                      name="owner"
                      value={accountFormData.owner}
                      onChange={handleAccountChange}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    >
                      <option value="client1">Client 1 ({client.first_name})</option>
                      {client.spouse_first_name && (
                        <option value="client2">Client 2 ({client.spouse_first_name})</option>
                      )}
                      <option value="joint">Joint</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase">Account Last 4</label>
                    <input
                      type="text"
                      name="account_last4"
                      maxLength="4"
                      pattern="\d{4}"
                      placeholder="e.g. 9876"
                      value={accountFormData.account_last4}
                      onChange={handleAccountChange}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase">Interest Rate % (Liability)</label>
                    <input
                      type="number"
                      step="0.01"
                      name="interest_rate"
                      placeholder="e.g. 5.75"
                      value={accountFormData.interest_rate}
                      onChange={handleAccountChange}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={submittingAccount}
                      className="w-full inline-flex items-center justify-center space-x-1.5 rounded-lg bg-primary py-2 px-3 text-xs font-bold text-white shadow-sm hover:bg-blue-brand-hover disabled:bg-slate-300"
                    >
                      <PlusCircle className="h-4 w-4" />
                      <span>Link Account</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Linked Accounts Grouped by Type */}
            <div className="mt-4 space-y-6">
              {client.accounts.length === 0 ? (
                <div className="text-center py-8 text-sm text-slate-500 italic bg-slate-50 border border-slate-200 rounded-xl">
                  No active financial accounts connected. Click Link Account to populate.
                </div>
              ) : (
                ['retirement', 'non_retirement', 'trust', 'liability'].map((type) => {
                  const typeAccounts = client.accounts.filter(a => a.account_type === type);
                  if (typeAccounts.length === 0) return null;

                  const typeLabels = {
                    retirement: 'Retirement Accounts',
                    non_retirement: 'Non-Retirement Accounts',
                    trust: 'Trust & Real Estate Properties',
                    liability: 'Liabilities & Outstanding Debts'
                  };

                  return (
                    <div key={type} className="space-y-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 pl-1">
                        {typeLabels[type]} ({typeAccounts.length})
                      </h4>
                      <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm bg-white">
                        <table className="min-w-full divide-y divide-slate-200">
                          <thead className="bg-slate-50 text-left">
                            <tr>
                              <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">Account</th>
                              <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">Owner</th>
                              <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">Rate</th>
                              <th className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wider text-slate-500">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 text-sm">
                            {typeAccounts.map((acc) => (
                              <tr key={acc.id} className="hover:bg-slate-50 transition-premium">
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-slate-800">
                                    {acc.account_subtype}{' '}
                                    {acc.account_last4 && <span className="text-xs font-normal text-slate-400">(...{acc.account_last4})</span>}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-xs font-semibold text-slate-650 capitalize">
                                  {acc.owner === 'client1' ? client.first_name : acc.owner === 'client2' ? (client.spouse_first_name || 'Spouse') : 'Joint'}
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-600 font-medium">
                                  {acc.interest_rate ? `${acc.interest_rate}%` : 'N/A'}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAccount(acc.id)}
                                    className="text-slate-400 hover:text-red-650 transition-premium"
                                    title="Remove account connection"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

          </div>
        </div>

      </div>
    </div>
  );
};

export default ClientDetailPage;
