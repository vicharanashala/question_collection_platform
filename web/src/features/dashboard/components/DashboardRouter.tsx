import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/stores/AuthContext'
import { isCurator, isFinance, isDistributor } from '@/config/roles'
import { AdminDashboardPage } from '@/features/dashboard/components/AdminDashboardPage'
import { CuratorDashboardPage } from '@/features/dashboard/components/CuratorDashboardPage'
import { FinanceDashboardPage } from '@/features/dashboard/components/FinanceDashboardPage'
import { DistributorDashboardPage } from '@/features/dashboard/components/DistributorDashboardPage'

export function DashboardRouter() {
  const { user } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (user?.role === 'user') navigate('/home', { replace: true })
  }, [user, navigate])

  if (user?.role === 'user') return null
  if (isCurator(user)) return <CuratorDashboardPage />
  if (isFinance(user)) return <FinanceDashboardPage />
  if (isDistributor(user)) return <DistributorDashboardPage />
  return <AdminDashboardPage />
}