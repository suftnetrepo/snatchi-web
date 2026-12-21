'use client'

import React from 'react'
import classNames from 'classnames'
import { useSidebar } from '../SidebarProvider'
import SidebarLogout from './SidebarLogout'

/**
 * @param {{ children?: React.ReactNode, footer?: React.ReactNode }} props
 */
export default function Sidebar({ children, footer = null }) {
	const { showSidebarState: [isShowSidebar] } = useSidebar()

	return <div className={classNames(
		"admin_sidebar d-flex flex-column position-fixed h-100 border-end",
		{
			show: isShowSidebar,
		},
	)} id="sidebar">
		<div className="sidebar-brand d-none d-md-flex align-items-center justify-content-center py-8">
			<img src="/img/logo.png" alt="Snatchi" className="img-fluid" />
		</div>

		<div className="sidebar-nav flex-fill border-top">
			{children}
		</div>

		<div className="sidebar-footer-nav border-top">
			{footer}
			<SidebarLogout />
		</div>
	</div>;
}
