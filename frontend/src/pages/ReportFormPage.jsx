import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import axiosInstance from '../api/axios';
import { downloadPdf } from '../api/downloadPdf';
import { 
  ArrowLeft, 
  Save, 
  ShieldAlert, 
  Sparkles, 
  CheckSquare, 
  Download, 
  FileText, 
  Archive, 
  RefreshCw, 
  ChevronRight, 
  ChevronLeft,
  Lock, 
  Unlock,
  CheckCircle,
  HelpCircle,
  X
} from 'lucide-react';
import { toast } from 'react-hot-toast';

const ReportFormPage = () => {
  const { id: clientId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  
  const [reportId, setReportId] = useState(location.state?.reportId || null);
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingDraft, setSavingDraft] = useState(false);
  const [generating, setGenerating] = useState(false);
  
  // Wizard steps: 'sacs' | 'tcc' | 'generate'
  const [currentStep, setCurrentStep] = useState('sacs');

  // Last quarter values for SACS hints
  const [lastQuarterSacs, setLastQuarterSacs] = useState({
    private_reserve_balance: 0.00,
    schwab_balance: 0.00,
    has_prev: false
  });

  // Local state for inputs
  const [balances, setBalances] = useState([]);
  const [sacsData, setSacsData] = useState({
    inflow: 0.00,
    outflow: 0.00,
    private_reserve_balance: 0.00,
    schwab_balance: 0.00,
    private_reserve_target: 0.00
  });

  // Real-time calculations computed locally in React
  const [localCalcs, setLocalCalcs] = useState({
    sacs: { excess: 0.00 },
    tcc: {
      client1_retirement_total: 0.00,
      client2_retirement_total: 0.00,
      non_retirement_total: 0.00,
      trust_value: 0.00,
      grand_total: 0.00,
      liabilities_total: 0.00
    }
  });

  // Verify calculation mismatch state
  const [calcVerified, setCalcVerified] = useState(false);

  // Success state after compilation
  const [showDownloadModal, setShowDownloadModal] = useState(false);

  // Fetch SACS previous values from last completed report
  const fetchPreviousSacsData = async (reportsList) => {
    try {
      const pastReports = reportsList.filter(
        (r) => r.status === 'complete' && r.id !== reportId
      );
      if (pastReports.length > 0) {
        // Sort by id desc to get the most recent completed report
        pastReports.sort((a, b) => b.id - a.id);
        const prevRes = await axiosInstance.get(`/reports/${pastReports[0].id}`);
        setLastQuarterSacs({
          private_reserve_balance: Number(prevRes.data.sacs_data.private_reserve_balance) || 0.00,
          schwab_balance: Number(prevRes.data.sacs_data.schwab_balance) || 0.00,
          has_prev: true
        });
      }
    } catch (err) {
      console.warn("Could not retrieve past quarter SACS reserve balances", err);
    }
  };

  // Fetch report details
  const fetchReportDetails = async (targetReportId) => {
    try {
      const response = await axiosInstance.get(`/reports/${targetReportId}`);
      const data = response.data;
      setReportData(data);
      
      // Map account balances to React state
      const balanceItems = data.account_balances.map((item) => ({
        account_id: item.account_id,
        account_subtype: item.account_subtype,
        account_type: item.account_type,
        owner: item.owner,
        account_last4: item.account_last4,
        interest_rate: item.interest_rate,
        balance: Number(item.current_balance?.balance) || 0.00,
        cash_balance: item.current_balance?.cash_balance !== null ? Number(item.current_balance?.cash_balance) : '',
        zillow_value: item.current_balance?.zillow_value !== null ? Number(item.current_balance?.zillow_value) : '',
        is_carried_forward: item.current_balance?.is_carried_forward || false,
        last_known_balance: Number(item.last_known_balance?.balance) || 0.00,
        last_known_cash_balance: item.last_known_balance?.cash_balance !== null ? Number(item.last_known_balance?.cash_balance) : '',
        last_known_zillow_value: item.last_known_balance?.zillow_value !== null ? Number(item.last_known_balance?.zillow_value) : ''
      }));
      setBalances(balanceItems);
      
      // Map SACS data
      const sacsInput = {
        inflow: Number(data.sacs_data.inflow) || 0.00,
        outflow: Number(data.sacs_data.outflow) || 0.00,
        private_reserve_balance: Number(data.sacs_data.private_reserve_balance) || 0.00,
        schwab_balance: Number(data.sacs_data.schwab_balance) || 0.00,
        private_reserve_target: Number(data.sacs_data.private_reserve_target) || 0.00
      };
      setSacsData(sacsInput);

      // Trigger load of previous SACS balances for hints
      const listRes = await axiosInstance.get(`/clients/${clientId}/reports`);
      await fetchPreviousSacsData(listRes.data);
      
    } catch (err) {
      console.error("Failed to load report details", err);
      toast.error("Failed to fetch report configuration.");
      navigate(`/clients/${clientId}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initReport = async () => {
      if (reportId) {
        await fetchReportDetails(reportId);
      } else {
        // Fallback: search for latest draft report for this client
        try {
          const response = await axiosInstance.get(`/clients/${clientId}/reports`);
          const drafts = response.data.filter((r) => r.status === 'draft');
          if (drafts.length > 0) {
            drafts.sort((a, b) => b.id - a.id);
            setReportId(drafts[0].id);
            await fetchReportDetails(drafts[0].id);
          } else {
            toast.error("No active draft report found. Starting new draft report.");
            navigate(`/clients/${clientId}`);
          }
        } catch (err) {
          console.error(err);
          navigate(`/clients/${clientId}`);
        }
      }
    };
    initReport();
  }, [clientId, reportId]);

  // Recalculate TCC and SACS totals locally in real-time as user types
  useEffect(() => {
    if (!balances.length) return;

    // SACS local metrics
    const excess = sacsData.inflow - sacsData.outflow;

    // TCC local metrics
    let c1_retirement = 0.00;
    let c2_retirement = 0.00;
    let non_retirement = 0.00;
    let trust = 0.00;
    let liabilities = 0.00;

    balances.forEach((b) => {
      const bal = Number(b.balance) || 0.00;
      if (b.account_type === 'retirement') {
        if (b.owner === 'client1') {
          c1_retirement += bal;
        } else if (b.owner === 'client2') {
          c2_retirement += bal;
        } else if (b.owner === 'joint') {
          c1_retirement += bal / 2;
          c2_retirement += bal / 2;
        }
      } else if (b.account_type === 'non_retirement') {
        non_retirement += bal;
      } else if (b.account_type === 'trust') {
        trust += bal;
      } else if (b.account_type === 'liability') {
        liabilities += bal;
      }
    });

    const grand_total = c1_retirement + c2_retirement + non_retirement + trust;

    setLocalCalcs({
      sacs: { excess },
      tcc: {
        client1_retirement_total: c1_retirement,
        client2_retirement_total: c2_retirement,
        non_retirement_total: non_retirement,
        trust_value: trust,
        grand_total,
        liabilities_total: liabilities
      }
    });

    // Mark verified as false until synchronized with server calculations
    setCalcVerified(false);
  }, [balances, sacsData]);

  // Debounce saving draft to backend for live calculations verification
  useEffect(() => {
    if (!reportId || !balances.length || loading) return;

    const timer = setTimeout(() => {
      const syncData = async () => {
        const balancesPayload = {
          balances: balances.map((b) => ({
            account_id: b.account_id,
            balance: Number(b.balance) || 0.00,
            cash_balance: b.cash_balance !== '' && b.cash_balance !== null ? Number(b.cash_balance) : null,
            zillow_value: b.zillow_value !== '' && b.zillow_value !== null ? Number(b.zillow_value) : null,
            is_carried_forward: b.is_carried_forward
          })),
          private_reserve_balance: Number(sacsData.private_reserve_balance) || 0.00,
          schwab_balance: Number(sacsData.schwab_balance) || 0.00
        };

        const sacsPayload = {
          inflow: Number(sacsData.inflow) || 0.00,
          outflow: Number(sacsData.outflow) || 0.00,
          private_reserve_balance: Number(sacsData.private_reserve_balance) || 0.00,
          schwab_balance: Number(sacsData.schwab_balance) || 0.00,
          private_reserve_target: Number(sacsData.private_reserve_target) || 0.00
        };

        try {
          // Silent background sync
          await axiosInstance.put(`/reports/${reportId}/balances`, balancesPayload);
          await axiosInstance.put(`/reports/${reportId}/sacs`, sacsPayload);
          const calcRes = await axiosInstance.get(`/reports/${reportId}/calculations`);
          
          const serverGrand = Number(calcRes.data.tcc.grand_total);
          const localGrand = localCalcs.tcc.grand_total;
          
          if (Math.abs(serverGrand - localGrand) < 0.1) {
            setCalcVerified(true);
          }
        } catch (err) {
          console.warn("Silent background calculations synchronization failed", err);
        }
      };
      
      syncData();
    }, 1500);

    return () => clearTimeout(timer);
  }, [balances, sacsData, reportId, loading, localCalcs.tcc.grand_total]);

  // Sync balances and SACS data with backend in real-time or on-demand
  const handleSaveDraft = async (silent = false) => {
    if (savingDraft) return;
    setSavingDraft(true);
    let draftToastId;
    if (!silent) {
      draftToastId = toast.loading("Saving reporting draft to database...");
    }

    const balancesPayload = {
      balances: balances.map((b) => ({
        account_id: b.account_id,
        balance: Number(b.balance) || 0.00,
        cash_balance: b.cash_balance !== '' && b.cash_balance !== null ? Number(b.cash_balance) : null,
        zillow_value: b.zillow_value !== '' && b.zillow_value !== null ? Number(b.zillow_value) : null,
        is_carried_forward: b.is_carried_forward
      })),
      private_reserve_balance: Number(sacsData.private_reserve_balance) || 0.00,
      schwab_balance: Number(sacsData.schwab_balance) || 0.00
    };

    const sacsPayload = {
      inflow: Number(sacsData.inflow) || 0.00,
      outflow: Number(sacsData.outflow) || 0.00,
      private_reserve_balance: Number(sacsData.private_reserve_balance) || 0.00,
      schwab_balance: Number(sacsData.schwab_balance) || 0.00,
      private_reserve_target: Number(sacsData.private_reserve_target) || 0.00
    };

    try {
      // 1. Sync accounts balances
      const balRes = await axiosInstance.put(`/reports/${reportId}/balances`, balancesPayload);

      // 2. Sync SACS settings
      const sacsRes = await axiosInstance.put(`/reports/${reportId}/sacs`, sacsPayload);

      // 3. Perform calculations verification against API
      const calcRes = await axiosInstance.get(`/reports/${reportId}/calculations`);
      
      // Compare local grand total with server grand total to ensure matching
      const serverGrand = Number(calcRes.data.tcc.grand_total);
      const localGrand = localCalcs.tcc.grand_total;
      
      if (Math.abs(serverGrand - localGrand) < 0.1) {
        setCalcVerified(true);
      } else {
        console.warn(`Calculations discrepancy detected: Server=${serverGrand}, Local=${localGrand}`);
      }

      if (!silent) {
        toast.success("Draft saved and calculations synchronized.", { id: draftToastId });
      }
    } catch (err) {
      console.error(err);
      if (!silent) {
        toast.error("Failed to sync draft with database.", { id: draftToastId });
      }
    } finally {
      setSavingDraft(false);
    }
  };

  const handleBalanceChange = (idx, field, val) => {
    setBalances((prev) => {
      const next = [...prev];
      next[idx] = {
        ...next[idx],
        [field]: val === '' ? '' : Number(val)
      };
      return next;
    });
  };

  const handleSacsChange = (field, val) => {
    setSacsData((prev) => ({
      ...prev,
      [field]: val === '' ? '' : Number(val)
    }));
  };

  // Handles "Use last value" checkbox toggle
  const handleUseLastValueToggle = (idx, checked) => {
    setBalances((prev) => {
      const next = [...prev];
      next[idx] = {
        ...next[idx],
        is_carried_forward: checked
      };
      
      if (checked) {
        // Populate inputs with last quarter balances
        next[idx].balance = next[idx].last_known_balance;
        next[idx].cash_balance = next[idx].last_known_cash_balance !== '' ? next[idx].last_known_cash_balance : '';
        next[idx].zillow_value = next[idx].last_known_zillow_value !== '' ? next[idx].last_known_zillow_value : '';
      }
      
      return next;
    });
  };

  // Compiles PDF files and marks report complete
  const handleCompileReport = async () => {
    // Save draft first to make sure server holds latest numbers
    await handleSaveDraft(true);

    setGenerating(true);
    const compileToast = toast.loading("Executing vector generators & compiling report PDFs...");

    try {
      const response = await axiosInstance.post(`/reports/${reportId}/generate`);
      toast.success("Quarterly Report generated successfully!", { id: compileToast });
      setShowDownloadModal(true);
    } catch (err) {
      console.error(err);
      const detail = err.response?.data?.detail;
      if (detail && detail.message) {
        toast.error(`Compilation failed: ${detail.message}`, { id: compileToast, duration: 6000 });
      } else if (detail && detail.empty_fields) {
        toast.error(`Compilation failed: ${detail.empty_fields.join(", ")}`, { id: compileToast, duration: 6000 });
      } else {
        toast.error("Failed to compile PDFs. Verify all balances are entered.", { id: compileToast });
      }
    } finally {
      setGenerating(false);
    }
  };

  // Stream PDF files downloads
  const triggerPdfDownload = async (event, endpoint, defaultFilename) => {
    event?.preventDefault();
    const downloadUrl = `${axiosInstance.defaults.baseURL}/reports/${reportId}/download/${endpoint}`;

    try {
      await downloadPdf(downloadUrl, defaultFilename);
      toast.success("Download started successfully.");
    } catch (error) {
      console.error("Download failed", error);
      toast.error("Failed to download report file. Please try again.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex flex-col items-center space-y-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
          <p className="text-sm font-medium text-slate-500">Preparing report compiling wizard...</p>
        </div>
      </div>
    );
  }

  // Identify empty or invalid values for visual warning highlights
  const incompleteFields = [];
  if (sacsData.private_reserve_balance === '' || sacsData.private_reserve_balance === null || sacsData.private_reserve_balance === undefined) {
    incompleteFields.push("SACS: Private Reserve Cash balance is missing");
  }
  if (sacsData.schwab_balance === '' || sacsData.schwab_balance === null || sacsData.schwab_balance === undefined) {
    incompleteFields.push("SACS: Schwab Investment balance is missing");
  }
  balances.forEach((b) => {
    if (b.account_type === 'retirement' || b.account_type === 'non_retirement') {
      if (b.balance === '' || b.balance === null || Number(b.balance) <= 0) {
        incompleteFields.push(`TCC: Balance for non-liability non-trust account ${b.account_subtype} (...${b.account_last4 || 'N/A'}) must be greater than 0`);
      }
    } else if (b.account_type === 'trust') {
      if (b.zillow_value === '' || b.zillow_value === null || Number(b.zillow_value) <= 0) {
        incompleteFields.push(`TCC: Zillow value for trust account ${b.account_subtype} (...${b.account_last4 || 'N/A'}) must be filled`);
      }
    }
  });

  const isFormIncomplete = incompleteFields.length > 0;
  const clientCleanName = `${reportData.client.full_name}`.replace(/\s+/g, '');

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Dynamic Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0 pb-6 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <Link
            to={`/clients/${clientId}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white shadow-sm hover:bg-slate-50 text-slate-600 transition-premium"
            title="Exit wizard"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-heading">
              Q{reportData.quarter} {reportData.year} Report — {reportData.client.full_name}
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Interactive quarterly balances entry wizard and real-time Net Worth analyzer.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => handleSaveDraft(false)}
            disabled={savingDraft || generating}
            className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 transition-premium"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${savingDraft ? 'animate-spin' : ''}`} />
            <span>Save Progress</span>
          </button>
        </div>
      </div>

      {/* Progress Timeline Indicator */}
      <div className="rounded-xl bg-slate-50 p-4 border border-slate-200">
        <nav className="flex items-center justify-center sm:justify-start" aria-label="Progress">
          <ol className="flex flex-wrap items-center space-x-4 space-y-0 text-sm font-semibold select-none">
            {/* Step 1 */}
            <li className="flex items-center">
              <button
                type="button"
                onClick={() => setCurrentStep('sacs')}
                className={`flex items-center space-x-2 transition-premium ${
                  currentStep === 'sacs' 
                    ? 'text-primary' 
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                  currentStep === 'sacs' 
                    ? 'bg-primary text-white' 
                    : 'bg-slate-200 text-slate-600'
                }`}>
                  1
                </span>
                <span>SACS Data</span>
              </button>
            </li>
            
            <li className="text-slate-350"><ChevronRight className="h-4.5 w-4.5" /></li>

            {/* Step 2 */}
            <li className="flex items-center">
              <button
                type="button"
                onClick={() => setCurrentStep('tcc')}
                className={`flex items-center space-x-2 transition-premium ${
                  currentStep === 'tcc' 
                    ? 'text-primary' 
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                  currentStep === 'tcc' 
                    ? 'bg-primary text-white' 
                    : 'bg-slate-200 text-slate-600'
                }`}>
                  2
                </span>
                <span>TCC Data</span>
              </button>
            </li>

            <li className="text-slate-350"><ChevronRight className="h-4.5 w-4.5" /></li>

            {/* Step 3 */}
            <li className="flex items-center">
              <button
                type="button"
                onClick={() => setCurrentStep('generate')}
                className={`flex items-center space-x-2 transition-premium ${
                  currentStep === 'generate' 
                    ? 'text-primary' 
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                  currentStep === 'generate' 
                    ? 'bg-primary text-white' 
                    : 'bg-slate-200 text-slate-600'
                }`}>
                  3
                </span>
                <span>Generate</span>
              </button>
            </li>
          </ol>
        </nav>
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Side: Wizard Forms */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* STEP 1: SACS DATA */}
          {currentStep === 'sacs' && (
            <div className="rounded-2xl bg-white p-6 shadow-md border border-slate-200 space-y-6 animate-fadeIn">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-md font-bold text-slate-900 font-heading">
                  Section 1 — SACS Cashflow Data
                </h2>
                <p className="text-xs text-slate-400 mt-1">Verify salary flows and enter savings reserve parameters.</p>
              </div>

              {/* Inflow & Outflow Locked fields */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Monthly Inflow (Salary)</span>
                  <span className="mt-1.5 block text-lg font-extrabold text-slate-700 flex items-center space-x-1.5">
                    <Lock className="h-4 w-4 text-slate-400" />
                    <span>${Number(sacsData.inflow).toLocaleString()}</span>
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-1">Locked from primary profile</span>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Monthly Outflow (Budget)</span>
                  <span className="mt-1.5 block text-lg font-extrabold text-slate-700 flex items-center space-x-1.5">
                    <Lock className="h-4 w-4 text-slate-400" />
                    <span className="text-red-outflow-dark">${Number(sacsData.outflow).toLocaleString()}</span>
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-1">Locked from primary profile</span>
                </div>

                {/* Instant Excess computation with Blue Highlight */}
                <div className="p-4 rounded-xl border border-blue-200 bg-blue-brand-light">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-primary">Calculated Excess Flow</span>
                  <span className="mt-1.5 block text-xl font-extrabold text-primary">
                    ${localCalcs.sacs.excess >= 0 ? '+' : ''}
                    {localCalcs.sacs.excess.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-primary block mt-1 font-semibold">Inflow - Outflow calculated instantly</span>
                </div>
              </div>

              {/* Manual Entry fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    Private Reserve Savings Balance ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={sacsData.private_reserve_balance}
                    onChange={(e) => handleSacsChange('private_reserve_balance', e.target.value)}
                    className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-1 focus:ring-primary ${
                      !sacsData.private_reserve_balance || Number(sacsData.private_reserve_balance) === 0
                        ? 'border-yellow-350 bg-yellow-50/20'
                        : 'border-slate-300 bg-white'
                    }`}
                    placeholder="0.00"
                  />
                  <p className="text-[10px] text-slate-400 mt-1 italic">
                    {lastQuarterSacs.has_prev 
                      ? `Last quarter: $${lastQuarterSacs.private_reserve_balance.toLocaleString()}`
                      : 'Hint: Last quarter: $0.00'
                    }
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    Schwab Brokerage Balance ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={sacsData.schwab_balance}
                    onChange={(e) => handleSacsChange('schwab_balance', e.target.value)}
                    className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-1 focus:ring-primary ${
                      !sacsData.schwab_balance || Number(sacsData.schwab_balance) === 0
                        ? 'border-yellow-350 bg-yellow-50/20'
                        : 'border-slate-300 bg-white'
                    }`}
                    placeholder="0.00"
                  />
                  <p className="text-[10px] text-slate-400 mt-1 italic">
                    {lastQuarterSacs.has_prev 
                      ? `Last quarter: $${lastQuarterSacs.schwab_balance.toLocaleString()}`
                      : 'Hint: Last quarter: $0.00'
                    }
                  </p>
                </div>
              </div>

              {/* Private Reserve target and formula representation */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 mt-4 space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">Auto-Calculated Private Reserve Target</span>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <span className="text-lg font-extrabold text-primary">
                    ${Number(sacsData.private_reserve_target).toLocaleString()}
                  </span>
                  <span className="text-xs font-medium text-slate-500 font-mono">
                    Formula: (6 × Monthly Expense Budget) + Total Insurance Deductibles
                  </span>
                </div>
              </div>

              {/* Next navigation */}
              <div className="flex justify-end pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    handleSaveDraft(true);
                    setCurrentStep('tcc');
                  }}
                  className="inline-flex items-center space-x-1.5 rounded-lg bg-primary py-2 px-4 text-xs font-bold text-white shadow hover:bg-blue-brand-hover transition-premium"
                >
                  <span>Proceed to TCC Balances</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

            </div>
          )}

          {/* STEP 2: TCC BALANCES */}
          {currentStep === 'tcc' && (
            <div className="rounded-2xl bg-white p-6 shadow-md border border-slate-200 space-y-6 animate-fadeIn">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-md font-bold text-slate-900 font-heading">
                  Section 2 — TCC Account Ledger Balances
                </h2>
                <p className="text-xs text-slate-400 mt-1">Configure individual connection balances grouped by registry category.</p>
              </div>

              {balances.length === 0 ? (
                <p className="text-sm italic text-slate-500 text-center py-6">No connected financial ledger accounts available.</p>
              ) : (
                ['retirement', 'non_retirement', 'trust', 'liability'].map((type) => {
                  const typeAccounts = balances.filter(b => b.account_type === type);
                  if (typeAccounts.length === 0) return null;

                  const typeLabels = {
                    retirement: 'Retirement Accounts (IRA, Roth, 401K)',
                    non_retirement: 'Non-Retirement Liquid Mappings',
                    trust: 'Trust Properties & Real Estate Mappings',
                    liability: 'Liabilities & Outstanding Debt Mappings'
                  };

                  return (
                    <div key={type} className="space-y-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 pl-1 border-b border-slate-100 pb-1.5">
                        {typeLabels[type]}
                      </h3>

                      <div className="space-y-4">
                        {balances.map((b, idx) => {
                          if (b.account_type !== type) return null;
                          const isInvestment = type === 'retirement' || type === 'non_retirement';
                          const isTrust = type === 'trust';
                          const isLiability = type === 'liability';

                          return (
                            <div 
                              key={b.account_id} 
                              className={`p-4 rounded-xl border space-y-4 relative transition-premium ${
                                b.is_carried_forward 
                                  ? 'bg-slate-50 border-slate-200' 
                                  : (b.balance === '' || Number(b.balance) === 0)
                                    ? 'border-yellow-250 bg-yellow-50/10'
                                    : 'bg-white border-slate-200'
                              }`}
                            >
                              {/* Account Identification Row */}
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                <div>
                                  <div className="flex items-center space-x-2">
                                    <span className="font-semibold text-slate-900 text-sm">
                                      {b.account_subtype}
                                    </span>
                                    {b.account_last4 && (
                                      <span className="text-xs text-slate-400 font-mono">
                                        (•••• {b.account_last4})
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 capitalize">
                                    Owner: {b.owner === 'client1' ? 'Client 1' : b.owner === 'client2' ? 'Client 2' : 'Joint'}
                                  </span>
                                </div>

                                {/* "Use last value" checkbox */}
                                <label className="inline-flex items-center space-x-1.5 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={b.is_carried_forward}
                                    onChange={(e) => handleUseLastValueToggle(idx, e.target.checked)}
                                    className="h-3.5 w-3.5 rounded border-slate-300 text-primary focus:ring-primary focus:outline-none"
                                  />
                                  <span className="text-xs font-semibold text-slate-500">Use last value</span>
                                </label>
                              </div>

                              {/* Form Field Mappings */}
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
                                {/* Balance input */}
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    Current Balance ($)
                                  </label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    required
                                    disabled={b.is_carried_forward}
                                    value={b.balance}
                                    onChange={(e) => handleBalanceChange(idx, 'balance', e.target.value)}
                                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-100 disabled:text-slate-400"
                                    placeholder="0.00"
                                  />
                                  <span className="text-[9px] text-slate-400 block mt-1 italic font-medium">
                                    Last quarter: ${Number(b.last_known_balance).toLocaleString()}
                                  </span>
                                </div>

                                {/* Cash Component for Investments */}
                                {isInvestment && (
                                  <div>
                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      Cash Component ($)
                                    </label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      disabled={b.is_carried_forward}
                                      value={b.cash_balance}
                                      onChange={(e) => handleBalanceChange(idx, 'cash_balance', e.target.value)}
                                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-100 disabled:text-slate-400"
                                      placeholder="Optional"
                                    />
                                    <span className="text-[9px] text-slate-400 block mt-1 italic font-medium">
                                      Last cash: ${b.last_known_cash_balance !== '' ? Number(b.last_known_cash_balance).toLocaleString() : 'N/A'}
                                    </span>
                                  </div>
                                )}

                                {/* Special Zillow field for properties */}
                                {isTrust && (
                                  <div>
                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1">
                                      <span>Zillow Home Value ($)</span>
                                      <HelpCircle className="h-3 w-3 text-slate-450" title="Reference property zestimate" />
                                    </label>
                                    <div className="flex items-center space-x-2 mt-1">
                                      <input
                                        type="number"
                                        step="0.01"
                                        disabled={b.is_carried_forward}
                                        value={b.zillow_value}
                                        onChange={(e) => handleBalanceChange(idx, 'zillow_value', e.target.value)}
                                        className="block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-100 disabled:text-slate-400"
                                        placeholder="Optional"
                                      />
                                      {b.zillow_value !== '' && !b.is_carried_forward && (
                                        <button
                                          type="button"
                                          onClick={() => handleBalanceChange(idx, 'balance', b.zillow_value)}
                                          className="px-2 py-1.5 bg-blue-50 border border-blue-200 text-primary font-bold rounded-lg text-[9px] hover:bg-blue-100"
                                          title="Sync Zillow to balance field"
                                        >
                                          Sync
                                        </button>
                                      )}
                                    </div>
                                    <span className="text-[9px] text-slate-400 block mt-1 italic font-medium">
                                      Last Zestimate: ${b.last_known_zillow_value !== '' ? Number(b.last_known_zillow_value).toLocaleString() : 'N/A'}
                                    </span>
                                  </div>
                                )}

                                {/* Locked interest parameters for liabilities */}
                                {isLiability && (
                                  <div className="flex flex-col justify-center">
                                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-450">Interest Parameter</span>
                                    <span className="mt-2 block text-xs font-semibold text-slate-650 flex items-center space-x-1">
                                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                                      <span>{b.interest_rate !== null ? `${b.interest_rate}% (Locked)` : 'N/A'}</span>
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}

              {/* Navigation and Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCurrentStep('sacs')}
                  className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white py-2 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-premium"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Back to SACS Data</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleSaveDraft(true);
                    setCurrentStep('generate');
                  }}
                  className="inline-flex items-center space-x-1.5 rounded-lg bg-primary py-2 px-4 text-xs font-bold text-white shadow hover:bg-blue-brand-hover transition-premium"
                >
                  <span>Proceed to Finalize</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

            </div>
          )}

          {/* STEP 3: GENERATE & FINALIZE */}
          {currentStep === 'generate' && (
            <div className="rounded-2xl bg-white p-6 shadow-md border border-slate-200 space-y-6 animate-fadeIn">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-md font-bold text-slate-900 font-heading">
                  Section 3 — Compile & Generate Vector PDFs
                </h2>
                <p className="text-xs text-slate-400 mt-1">Review balance data completeness and compile high-resolution vector PDF sheets.</p>
              </div>

              {/* Incomplete items visual list */}
              {isFormIncomplete ? (
                <div className="rounded-2xl bg-yellow-50 border border-yellow-250 p-6 space-y-4">
                  <div className="flex items-center space-x-2 text-yellow-800">
                    <ShieldAlert className="h-5 w-5 text-yellow-600 shrink-0" />
                    <span className="font-bold text-sm">Incomplete Client Ledger Fields Detected ({incompleteFields.length})</span>
                  </div>
                  <p className="text-xs text-yellow-750 leading-relaxed">
                    You cannot finalize report files compilation until all connections carry values. Please complete the following balance items:
                  </p>
                  <ul className="text-xs font-semibold text-yellow-700 list-disc list-inside space-y-1.5 pl-1 leading-relaxed">
                    {incompleteFields.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        // Automatically direct them to the first step containing issues
                        const hasSacsEmpty = !sacsData.private_reserve_balance || !sacsData.schwab_balance;
                        setCurrentStep(hasSacsEmpty ? 'sacs' : 'tcc');
                      }}
                      className="inline-flex items-center space-x-1.5 rounded-lg bg-yellow-600 py-1.5 px-3 text-xs font-bold text-white hover:bg-yellow-750 transition-premium"
                    >
                      <span>Fix Incomplete Fields</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-250 p-6 space-y-3">
                  <div className="flex items-center space-x-2 text-emerald-800">
                    <CheckCircle className="h-5 w-5 text-emerald-600 shrink-0" />
                    <span className="font-bold text-sm">All Ledger Balances Complete!</span>
                  </div>
                  <p className="text-xs text-emerald-700 leading-relaxed">
                    Every active financial account mapping and cash reserve parameter has been successfully verified. Click the Compile button below to generate high-resolution SACS and TCC PDF outputs.
                  </p>
                </div>
              )}

              {/* Generate actions */}
              <div className="pt-4 border-t border-slate-100 flex flex-col space-y-4">
                <button
                  type="button"
                  onClick={handleCompileReport}
                  disabled={isFormIncomplete || generating}
                  className="w-full inline-flex items-center justify-center space-x-2 rounded-xl bg-primary py-3.5 px-4 text-sm font-bold text-white shadow-md hover:bg-blue-brand-hover disabled:bg-slate-350 disabled:cursor-not-allowed transition-premium"
                >
                  {generating ? (
                    <>
                      <RefreshCw className="h-4.5 w-4.5 animate-spin" />
                      <span>Generating Vector Components...</span>
                    </>
                  ) : (
                    <>
                      <CheckSquare className="h-4.5 w-4.5" />
                      <span>Finalize & Generate Reports</span>
                    </>
                  )}
                </button>

                <div className="flex justify-start">
                  <button
                    type="button"
                    onClick={() => setCurrentStep('tcc')}
                    className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white py-2 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-premium"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Back to TCC Balances</span>
                  </button>
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Right Column: Calculations Sidebar */}
        <div className="lg:col-span-1 space-y-6">
          <div className="rounded-2xl bg-white p-6 border border-slate-200 shadow-md sticky top-24 space-y-6">
            
            {/* Sidebar header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-md font-bold text-slate-900 font-heading">
                Live Calculations
              </h3>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center space-x-1 ${
                calcVerified 
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-150' 
                  : 'bg-amber-50 text-amber-700 border border-amber-150 animate-pulse'
              }`}>
                <span>{calcVerified ? 'Verified ✓' : 'Syncing...'}</span>
              </span>
            </div>

            {/* Calculations summaries */}
            <div className="space-y-6 text-sm">
              
              {/* SACS Summary */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">SACS Cash Flow Summary</h4>
                
                <div className="flex items-center justify-between font-semibold text-slate-700">
                  <span className="flex items-center space-x-1">
                    <span className="text-emerald-600">✓</span>
                    <span>Monthly Inflow:</span>
                  </span>
                  <span>${Number(sacsData.inflow).toLocaleString()}</span>
                </div>

                <div className="flex items-center justify-between font-semibold text-slate-700">
                  <span className="flex items-center space-x-1">
                    <span className="text-red-500">✓</span>
                    <span>Monthly Outflow:</span>
                  </span>
                  <span className="text-red-outflow-dark">${Number(sacsData.outflow).toLocaleString()}</span>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-2 font-bold text-slate-900 bg-slate-50/50 p-1.5 rounded-lg">
                  <span className="flex items-center space-x-1">
                    <span className="text-primary">✓</span>
                    <span>Monthly Excess Flow:</span>
                  </span>
                  <span className="text-primary">${localCalcs.sacs.excess.toLocaleString()}</span>
                </div>
              </div>

              {/* TCC Net Worth Quadrants Summary */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">TCC Quadrant Net Worth</h4>
                
                <div className="flex items-center justify-between font-semibold text-slate-700">
                  <span className="flex items-center space-x-1">
                    <span className="text-slate-500">✓</span>
                    <span>Client 1 Retirement:</span>
                  </span>
                  <span>${localCalcs.tcc.client1_retirement_total.toLocaleString()}</span>
                </div>

                {localCalcs.tcc.client2_retirement_total > 0 && (
                  <div className="flex items-center justify-between font-semibold text-slate-700">
                    <span className="flex items-center space-x-1">
                      <span className="text-slate-500">✓</span>
                      <span>Client 2 Retirement:</span>
                    </span>
                    <span>${localCalcs.tcc.client2_retirement_total.toLocaleString()}</span>
                  </div>
                )}

                <div className="flex items-center justify-between font-semibold text-slate-700">
                  <span className="flex items-center space-x-1">
                    <span className="text-slate-500">✓</span>
                    <span>Non-Retirement:</span>
                  </span>
                  <span>${localCalcs.tcc.non_retirement_total.toLocaleString()}</span>
                </div>

                <div className="flex items-center justify-between font-semibold text-slate-700">
                  <span className="flex items-center space-x-1">
                    <span className="text-slate-500">✓</span>
                    <span>Trust Property Value:</span>
                  </span>
                  <span>${localCalcs.tcc.trust_value.toLocaleString()}</span>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-2 font-bold text-lg text-primary bg-blue-50/50 p-2 rounded-lg mt-2">
                  <span className="flex items-center space-x-1">
                    <span className="text-primary">✓</span>
                    <span>Grand Total Net Worth:</span>
                  </span>
                  <span>${localCalcs.tcc.grand_total.toLocaleString()}</span>
                </div>
              </div>

              {/* Liabilities Box (displayed separate) */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">TCC Separate Liabilities</h4>
                <div className="flex items-center justify-between font-bold text-red-outflow-dark bg-red-50/40 p-2 rounded-lg">
                  <span className="flex items-center space-x-1">
                    <span className="text-red-500">✓</span>
                    <span>Liabilities Total:</span>
                  </span>
                  <span>${localCalcs.tcc.liabilities_total.toLocaleString()}</span>
                </div>
              </div>

              {/* Warning list overlay inside calculations card */}
              {isFormIncomplete && (
                <div className="rounded-xl bg-yellow-50 border border-yellow-200 p-4 space-y-1.5">
                  <div className="flex items-center space-x-1 text-[11px] font-bold uppercase text-yellow-800">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-yellow-600" />
                    <span>Incomplete Inputs ({incompleteFields.length})</span>
                  </div>
                  <ul className="text-[10px] text-yellow-700 list-disc list-inside space-y-1 pl-0.5 leading-relaxed font-semibold">
                    {incompleteFields.slice(0, 3).map((item, idx) => (
                      <li key={idx} className="truncate">{item}</li>
                    ))}
                    {incompleteFields.length > 3 && (
                      <li>And {incompleteFields.length - 3} more empty values...</li>
                    )}
                  </ul>
                </div>
              )}

            </div>
          </div>
        </div>

      </div>

      {/* DOWNLOAD SUCCESS MODAL */}
      {showDownloadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 relative animate-zoomIn space-y-6">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between">
              <div className="flex items-center space-x-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <CheckCircle className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Your reports are ready!</h3>
                  <p className="text-xs text-slate-500 font-medium">Q{reportData.quarter} {reportData.year} compiled vector PDFs.</p>
                </div>
              </div>
              <button 
                onClick={() => {
                  setShowDownloadModal(false);
                  navigate(`/clients/${clientId}`);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Downloads options list */}
            <div className="divide-y divide-slate-100 bg-slate-50 rounded-xl border border-slate-200/60 p-2 space-y-1">
              
              {/* SACS Download */}
              <div className="flex items-center justify-between p-3">
                <div className="flex items-center space-x-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-primary">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <span className="block text-xs font-bold text-slate-800">SACS Cash Flow PDF</span>
                    <span className="block text-[10px] text-slate-400 font-medium">Emergency Reserve cash flows sheet</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => triggerPdfDownload(e, 'sacs', `${clientCleanName}_SACS_Q${reportData.quarter}_${reportData.year}.pdf`)}
                  className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-150 transition-premium"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500" />
                  <span>Download SACS</span>
                </button>
              </div>

              {/* TCC Download */}
              <div className="flex items-center justify-between p-3">
                <div className="flex items-center space-x-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                    <Sparkles className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <span className="block text-xs font-bold text-slate-800">TCC Quadrant PDF</span>
                    <span className="block text-[10px] text-slate-400 font-medium">Asset commitment net worth chart</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => triggerPdfDownload(e, 'tcc', `${clientCleanName}_TCC_Q${reportData.quarter}_${reportData.year}.pdf`)}
                  className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-150 transition-premium"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500" />
                  <span>Download TCC</span>
                </button>
              </div>

              {/* Both ZIP Download */}
              <div className="flex items-center justify-between p-3">
                <div className="flex items-center space-x-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                    <Archive className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <span className="block text-xs font-bold text-slate-800">Consolidated Package (ZIP)</span>
                    <span className="block text-[10px] text-slate-400 font-medium">Holds both compiled PDF reports</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => triggerPdfDownload(e, 'both', `${clientCleanName}_Reports_Q${reportData.quarter}_${reportData.year}.zip`)}
                  className="inline-flex items-center space-x-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-750 transition-premium"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download ZIP</span>
                </button>
              </div>

            </div>

            {/* Modal Exit */}
            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowDownloadModal(false);
                  navigate(`/clients/${clientId}`);
                }}
                className="inline-flex items-center space-x-1.5 rounded-lg bg-primary py-2 px-4 text-xs font-bold text-white shadow hover:bg-blue-brand-hover transition-premium"
              >
                <span>Done</span>
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};

export default ReportFormPage;
