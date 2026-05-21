import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import axiosInstance from '../api/axios';
import { Save, ArrowLeft, Trash2, Plus, Users, Landmark, CreditCard, Shield } from 'lucide-react';
import { toast } from 'react-hot-toast';

const ClientFormPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEditMode = !!id;

  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    spouse_first_name: '',
    spouse_last_name: '',
    client1_dob: '',
    client2_dob: '',
    client1_ssn_last4: '',
    client2_ssn_last4: '',
    monthly_salary: 0.00,
    monthly_expense_budget: 0.00,
    insurance_deductibles: 0.00,
    floor_amount: 1000.00,
    property_address: ''
  });

  // Spouse toggle state
  const [hasSpouse, setHasSpouse] = useState(false);

  // Accounts state
  const [accounts, setAccounts] = useState([]);
  const [deletedAccountIds, setDeletedAccountIds] = useState([]);

  const [loading, setLoading] = useState(isEditMode);
  const [submitting, setSubmitting] = useState(false);

  // Subtype mapping based on account type
  const getSubtypesForType = (type) => {
    switch (type) {
      case 'retirement':
        return ['IRA', 'Roth IRA', '401K', 'Pension'];
      case 'non_retirement':
        return ['Brokerage', 'Joint', 'E-Trade', 'Other'];
      case 'trust':
        return ['Property Trust'];
      case 'liability':
        return ['Mortgage', 'Auto Loan', 'Other'];
      default:
        return [];
    }
  };

  useEffect(() => {
    if (isEditMode) {
      const fetchClientDetails = async () => {
        try {
          const response = await axiosInstance.get(`/clients/${id}`);
          const data = response.data;
          
          setFormData({
            first_name: data.first_name || '',
            last_name: data.last_name || '',
            spouse_first_name: data.spouse_first_name || '',
            spouse_last_name: data.spouse_last_name || '',
            client1_dob: data.client1_dob || '',
            client2_dob: data.client2_dob || '',
            client1_ssn_last4: data.client1_ssn_last4 || '',
            client2_ssn_last4: data.client2_ssn_last4 || '',
            monthly_salary: Number(data.monthly_salary) || 0.00,
            monthly_expense_budget: Number(data.monthly_expense_budget) || 0.00,
            insurance_deductibles: Number(data.insurance_deductibles) || 0.00,
            floor_amount: Number(data.floor_amount) || 1000.00,
            property_address: data.property_address || ''
          });

          // Enable spouse sections if spouse details are filled
          if (data.spouse_first_name || data.spouse_last_name) {
            setHasSpouse(true);
          }

          // Populate linked accounts
          if (data.accounts && Array.isArray(data.accounts)) {
            setAccounts(data.accounts.map(acc => ({
              id: acc.id,
              isNew: false,
              account_type: acc.account_type,
              account_subtype: acc.account_subtype,
              owner: acc.owner,
              account_last4: acc.account_last4 || '',
              interest_rate: acc.interest_rate !== null ? acc.interest_rate : '',
              is_active: acc.is_active
            })));
          }

        } catch (err) {
          console.error("Failed to load client details", err);
          toast.error("Failed to load client profile.");
          navigate('/clients');
        } finally {
          setLoading(false);
        }
      };
      fetchClientDetails();
    }
  }, [id, isEditMode, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name.includes('salary') || name.includes('budget') || name.includes('deductibles') || name.includes('floor')
        ? (value === '' ? '' : Number(value))
        : value
    }));
  };

  // Spouse toggle check handler
  const handleSpouseToggle = (e) => {
    const checked = e.target.checked;
    setHasSpouse(checked);
    if (!checked) {
      // Clear spouse values
      setFormData(prev => ({
        ...prev,
        spouse_first_name: '',
        spouse_last_name: '',
        client2_dob: '',
        client2_ssn_last4: ''
      }));
    }
  };

  // Accounts CRUD locally
  const handleAddAccount = () => {
    setAccounts(prev => [
      ...prev,
      {
        id: `new-${Date.now()}`,
        isNew: true,
        account_type: 'retirement',
        account_subtype: 'IRA',
        owner: 'client1',
        account_last4: '',
        interest_rate: '',
        is_active: true
      }
    ]);
  };

  const handleAccountFieldChange = (accId, field, value) => {
    setAccounts(prev => prev.map(acc => {
      if (acc.id === accId) {
        const updatedAcc = { ...acc, [field]: value };
        // Reset subtype if type changes
        if (field === 'account_type') {
          const newSubtypes = getSubtypesForType(value);
          updatedAcc.account_subtype = newSubtypes[0] || '';
          if (value !== 'liability') {
            updatedAcc.interest_rate = '';
          }
        }
        return updatedAcc;
      }
      return acc;
    }));
  };

  const handleRemoveAccount = (accId) => {
    const targetAcc = accounts.find(acc => acc.id === accId);
    if (targetAcc && !targetAcc.isNew) {
      // Track existing accounts to delete them from backend on Save
      setDeletedAccountIds(prev => [...prev, targetAcc.id]);
    }
    setAccounts(prev => prev.filter(acc => acc.id !== accId));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Accounts field validations
    for (let acc of accounts) {
      if (!acc.account_subtype) {
        toast.error("Please ensure all linked accounts specify a subtype.");
        return;
      }
      if (acc.account_last4 && !/^\d{4}$/.test(acc.account_last4)) {
        toast.error("Account last 4 digits must contain exactly 4 numeric characters.");
        return;
      }
    }

    setSubmitting(true);
    const loadingToast = toast.loading(isEditMode ? 'Synchronizing client parameters...' : 'Seeding new client registry...');

    // Clean up spouse values if toggled off
    const clientPayload = {
      ...formData,
      spouse_first_name: hasSpouse ? (formData.spouse_first_name || null) : null,
      spouse_last_name: hasSpouse ? (formData.spouse_last_name || null) : null,
      client2_dob: hasSpouse ? (formData.client2_dob || null) : null,
      client2_ssn_last4: hasSpouse ? (formData.client2_ssn_last4 || null) : null,
      property_address: formData.property_address || null
    };

    try {
      let clientId = id;
      
      // 1. Save or Update primary client demography
      if (isEditMode) {
        await axiosInstance.put(`/clients/${id}`, clientPayload);
      } else {
        const clientRes = await axiosInstance.post('/clients', clientPayload);
        clientId = clientRes.data.id;
      }

      // 2. Perform Account Ledger deletions
      if (isEditMode && deletedAccountIds.length > 0) {
        await Promise.all(
          deletedAccountIds.map(accId => 
            axiosInstance.delete(`/clients/${clientId}/accounts/${accId}`)
          )
        );
      }

      // 3. Perform Account additions and updates
      await Promise.all(
        accounts.map(async (acc) => {
          const accountPayload = {
            account_type: acc.account_type,
            account_subtype: acc.account_subtype,
            owner: acc.owner,
            account_last4: acc.account_last4 || null,
            interest_rate: acc.account_type === 'liability' && acc.interest_rate !== '' ? Number(acc.interest_rate) : null,
            is_active: acc.is_active
          };

          if (acc.isNew) {
            // POST new accounts
            await axiosInstance.post(`/clients/${clientId}/accounts`, accountPayload);
          } else {
            // PUT updated parameters for existing accounts
            await axiosInstance.put(`/clients/${clientId}/accounts/${acc.id}`, accountPayload);
          }
        })
      );

      toast.success(
        isEditMode 
          ? 'Client demography and accounts synchronized.' 
          : 'New client and accounts created.', 
        { id: loadingToast }
      );
      
      navigate(`/clients/${clientId}`);

    } catch (err) {
      console.error(err);
      const detail = err.response?.data?.detail;
      const errorMsg = typeof detail === 'string' ? detail : 'Failed to save client registry. Please check constraints.';
      toast.error(errorMsg, { id: loadingToast });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex flex-col items-center space-y-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
          <p className="text-sm font-medium text-slate-500">Loading client registry details...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8">
      
      {/* Top breadcrumb header */}
      <div className="flex items-center justify-between pb-6 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <Link
            to={isEditMode ? `/clients/${id}` : '/clients'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white shadow-sm hover:bg-slate-50 text-slate-600 transition-premium"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-heading">
              {isEditMode ? 'Modify Client Configuration' : 'Register New Client'}
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Configure demographics, financial budgets, and connection ledgers.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-8 space-y-8">
        
        {/* SECTION 1 - CLIENT INFO */}
        <div className="rounded-2xl bg-white p-6 shadow-md border border-slate-200 space-y-6">
          <div className="border-b border-slate-100 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-md font-bold text-slate-900 font-heading flex items-center space-x-2">
                <Users className="h-5 w-5 text-primary" />
                <span>Section 1 — Client Demographics</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">Configure legal identity matching and date of birth constraints.</p>
            </div>
            
            {/* Spouse Toggle */}
            <label className="inline-flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 cursor-pointer transition-premium hover:bg-slate-100 select-none">
              <input
                type="checkbox"
                checked={hasSpouse}
                onChange={handleSpouseToggle}
                className="h-4 w-4 rounded border-slate-350 text-primary focus:ring-primary focus:outline-none"
              />
              <span className="text-xs font-bold text-slate-700">Add Spouse (Client 2)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Client 1 Box */}
            <div className="p-4 rounded-xl border border-slate-150 bg-slate-50/50 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200/60 pb-1.5">
                Primary Client (Client 1)
              </h3>
              
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550">First Name</label>
                    <input
                      type="text"
                      name="first_name"
                      required
                      value={formData.first_name}
                      onChange={handleChange}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                      placeholder="John"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550">Last Name</label>
                    <input
                      type="text"
                      name="last_name"
                      required
                      value={formData.last_name}
                      onChange={handleChange}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                      placeholder="Doe"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550">Date of Birth</label>
                  <input
                    type="date"
                    name="client1_dob"
                    required
                    value={formData.client1_dob}
                    onChange={handleChange}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550">SSN Last 4 Digits</label>
                  <input
                    type="text"
                    name="client1_ssn_last4"
                    required
                    maxLength="4"
                    pattern="\d{4}"
                    value={formData.client1_ssn_last4}
                    onChange={handleChange}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary font-mono"
                    placeholder="1234"
                  />
                </div>
              </div>
            </div>

            {/* Spouse Client 2 Box */}
            {hasSpouse ? (
              <div className="p-4 rounded-xl border border-slate-150 bg-slate-50/50 space-y-4 animate-fadeIn">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200/60 pb-1.5">
                  Spouse Client (Client 2)
                </h3>
                
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550">First Name</label>
                      <input
                        type="text"
                        name="spouse_first_name"
                        required={hasSpouse}
                        value={formData.spouse_first_name}
                        onChange={handleChange}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                        placeholder="Jane"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550">Last Name</label>
                      <input
                        type="text"
                        name="spouse_last_name"
                        required={hasSpouse}
                        value={formData.spouse_last_name}
                        onChange={handleChange}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                        placeholder="Doe"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550">Date of Birth</label>
                    <input
                      type="date"
                      name="client2_dob"
                      required={hasSpouse}
                      value={formData.client2_dob}
                      onChange={handleChange}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550">SSN Last 4 Digits</label>
                    <input
                      type="text"
                      name="client2_ssn_last4"
                      required={hasSpouse}
                      maxLength="4"
                      pattern="\d{4}"
                      value={formData.client2_ssn_last4}
                      onChange={handleChange}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary font-mono"
                      placeholder="5678"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center p-6 border border-dashed border-slate-200 rounded-xl bg-slate-50/30 text-center">
                <Users className="h-8 w-8 text-slate-350 mb-2" />
                <h4 className="text-xs font-bold text-slate-500">Single Filer Model</h4>
                <p className="text-[10px] text-slate-400 max-w-[220px] mt-1">
                  Spouse accounts and calculations are disabled. Toggle Add Spouse if filing jointly.
                </p>
              </div>
            )}

          </div>
        </div>

        {/* SECTION 2 - FINANCIAL INFO */}
        <div className="rounded-2xl bg-white p-6 shadow-md border border-slate-200 space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-md font-bold text-slate-900 font-heading flex items-center space-x-2">
              <Landmark className="h-5 w-5 text-primary" />
              <span>Section 2 — Financial Parameters & Targets</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">Used to establish SACS inflows, outflow margins, and dynamic targets.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-650">Monthly Take-Home Salary ($)</label>
              <input
                type="number"
                step="0.01"
                name="monthly_salary"
                required
                value={formData.monthly_salary}
                onChange={handleChange}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="5000.00"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-650">Monthly Expense Budget ($)</label>
              <input
                type="number"
                step="0.01"
                name="monthly_expense_budget"
                required
                value={formData.monthly_expense_budget}
                onChange={handleChange}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="3500.00"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-650">Insurance Deductibles ($)</label>
              <input
                type="number"
                step="0.01"
                name="insurance_deductibles"
                required
                value={formData.insurance_deductibles}
                onChange={handleChange}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="1500.00"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-650">Account Safety Floor ($)</label>
              <input
                type="number"
                step="0.01"
                name="floor_amount"
                required
                value={formData.floor_amount}
                onChange={handleChange}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="1000.00"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase text-slate-650">Trust Real Estate Property Address</label>
              <input
                type="text"
                name="property_address"
                value={formData.property_address}
                onChange={handleChange}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="e.g. 123 Maple Dr, Seattle, WA 98101"
              />
            </div>
          </div>
        </div>

        {/* SECTION 3 - ACCOUNTS */}
        <div className="rounded-2xl bg-white p-6 shadow-md border border-slate-200 space-y-6">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
            <div>
              <h2 className="text-md font-bold text-slate-900 font-heading flex items-center space-x-2">
                <CreditCard className="h-5 w-5 text-primary" />
                <span>Section 3 — Linked Connection Ledgers</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">Configure physical bank, retirement, property trust, or debt linkages.</p>
            </div>

            <button
              type="button"
              onClick={handleAddAccount}
              className="inline-flex items-center space-x-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-100 transition-premium"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Account</span>
            </button>
          </div>

          {/* Accounts Rows */}
          {accounts.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500 italic bg-slate-50/50 border border-slate-200 border-dashed rounded-xl">
              No financial connection ledgers added yet. Click Add Account to add retirement or loan mappings.
            </div>
          ) : (
            <div className="space-y-4">
              {accounts.map((acc, index) => (
                <div key={acc.id} className="p-4 rounded-xl border border-slate-250 bg-slate-50/50 space-y-4 relative animate-fadeIn">
                  
                  {/* Account Header info */}
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-450 bg-slate-200/80 px-2 py-0.5 rounded-md">
                      Account #{index + 1} {acc.isNew ? '(Unsaved New)' : '(Synced)'}
                    </span>
                    
                    <button
                      type="button"
                      onClick={() => handleRemoveAccount(acc.id)}
                      className="text-slate-400 hover:text-red-650 transition-premium"
                      title="Unlink account"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Form Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                    
                    {/* Account Type dropdown */}
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Account Type</label>
                      <select
                        value={acc.account_type}
                        onChange={(e) => handleAccountFieldChange(acc.id, 'account_type', e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary font-semibold"
                      >
                        <option value="retirement">Retirement</option>
                        <option value="non_retirement">Non-Retirement</option>
                        <option value="trust">Trust</option>
                        <option value="liability">Liability</option>
                      </select>
                    </div>

                    {/* Account Subtype dropdown */}
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Subtype</label>
                      <select
                        value={acc.account_subtype}
                        onChange={(e) => handleAccountFieldChange(acc.id, 'account_subtype', e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary font-semibold"
                      >
                        {getSubtypesForType(acc.account_type).map((sub) => (
                          <option key={sub} value={sub}>{sub}</option>
                        ))}
                      </select>
                    </div>

                    {/* Account Owner dropdown */}
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Owner</label>
                      <select
                        value={acc.owner}
                        onChange={(e) => handleAccountFieldChange(acc.id, 'owner', e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary font-semibold"
                      >
                        <option value="client1">Client 1 ({formData.first_name || 'Primary'})</option>
                        {hasSpouse && (
                          <option value="client2">Client 2 ({formData.spouse_first_name || 'Spouse'})</option>
                        )}
                        <option value="joint">Joint</option>
                      </select>
                    </div>

                    {/* Account Last 4 */}
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Last 4 Digits</label>
                      <input
                        type="text"
                        maxLength="4"
                        pattern="\d{4}"
                        value={acc.account_last4}
                        onChange={(e) => handleAccountFieldChange(acc.id, 'account_last4', e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary font-mono font-semibold"
                        placeholder="e.g. 9876"
                      />
                    </div>

                    {/* Interest Rate (only for liabilities) */}
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Interest % (Liability)</label>
                      <input
                        type="number"
                        step="0.01"
                        disabled={acc.account_type !== 'liability'}
                        value={acc.interest_rate}
                        onChange={(e) => handleAccountFieldChange(acc.id, 'interest_rate', e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary disabled:bg-slate-100 disabled:text-slate-400 font-semibold"
                        placeholder="N/A"
                      />
                    </div>

                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200">
          <Link
            to={isEditMode ? `/clients/${id}` : '/clients'}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition-premium hover:bg-slate-50"
          >
            Cancel
          </Link>
          
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center space-x-2 rounded-lg bg-primary py-2 px-4 text-sm font-semibold text-white shadow-sm transition-premium hover:bg-blue-brand-hover disabled:bg-slate-300"
          >
            <Save className="h-4 w-4" />
            <span>{submitting ? 'Saving modifications...' : 'Save Configuration'}</span>
          </button>
        </div>

      </form>

    </div>
  );
};

export default ClientFormPage;
