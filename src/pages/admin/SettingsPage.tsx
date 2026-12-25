import React from 'react';
import { Navigate } from 'react-router-dom';
import { usePermissions } from '@/hooks/usePermissions';

/** /admin/settings has no page of its own: the tools are in the sidebar under Settings. Old links open the first one the role may use. */
const SettingsPage: React.FC = () => {
  const { can } = usePermissions();
  const to = can('migration-cleaner.read')
    ? '/admin/settings/migration-cleaner'
    : can('help-request-cleaner.read')
      ? '/admin/settings/help-request-cleaner'
      : '/admin';
  return <Navigate to={to} replace />;
};

export default SettingsPage;
