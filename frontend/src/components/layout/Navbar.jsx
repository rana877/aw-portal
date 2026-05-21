import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { User, LogOut, Users } from 'lucide-react';

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (!user) return null;

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white/85 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          
          {/* Logo / Company Name */}
          <div className="flex items-center space-x-8">
            <Link to="/" className="flex items-center space-x-2">
              {/* Premium geometric branding mark */}
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white font-bold text-lg shadow-sm">
                AW
              </div>
              <span className="text-xl font-bold tracking-tight text-primary font-heading">
                AW Client Portal
              </span>
            </Link>

            {/* Navigation links */}
            <div className="hidden md:flex items-center space-x-1">
              <NavLink
                to="/clients"
                className={({ isActive }) =>
                  `flex items-center space-x-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-premium ${
                    isActive
                      ? 'bg-blue-brand-light text-primary'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                <Users className="h-4 w-4" />
                <span>Clients</span>
              </NavLink>
            </div>
          </div>

          {/* User profile & Logout */}
          <div className="flex items-center space-x-4">
            
            {/* Small screen mobile nav indicator for Clients */}
            <div className="flex md:hidden items-center mr-2">
              <NavLink
                to="/clients"
                className={({ isActive }) =>
                  `flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-premium ${
                    isActive
                      ? 'bg-blue-brand-light text-primary'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                <Users className="h-3.5 w-3.5" />
                <span>Clients</span>
              </NavLink>
            </div>

            <div className="flex items-center space-x-3 border-l border-slate-200 pl-4">
              <div className="flex items-center space-x-2 bg-slate-50 border border-slate-100 rounded-full py-1 px-3">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-brand-light text-primary">
                  <User className="h-3.5 w-3.5" />
                </div>
                <span className="text-xs font-semibold text-slate-700 hidden sm:inline">
                  {user.username}
                </span>
              </div>

              <button
                onClick={handleLogout}
                className="flex items-center space-x-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-premium hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                title="Sign out of your session"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          </div>
          
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
