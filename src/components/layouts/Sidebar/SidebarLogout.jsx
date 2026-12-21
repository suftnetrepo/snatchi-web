'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { signOut } from 'next-auth/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowRightFromBracket } from '@fortawesome/free-solid-svg-icons'
import { ChatContextProvider, useChatContext } from '@/hooks/ChatContext'

function SidebarLogoutItem() {
  const { signOutChatRoom } = useChatContext()
  const router = useRouter()

  const handleSignOut = async () => {
    await signOut({ redirect: false })
    signOutChatRoom()
    router.push('/login')
  }

  return (
    <div className="nav-item">
      <button
        type="button"
        className="nav-link px-3 py-2 d-flex align-items-center w-100 border-0 bg-transparent text-start"
        onClick={handleSignOut}
      >
        <FontAwesomeIcon size="xl" className="nav-icon ms-n3" icon={faArrowRightFromBracket} />
        Logout
      </button>
    </div>
  )
}

export default function SidebarLogout() {
  return (
    <ChatContextProvider>
      <SidebarLogoutItem />
    </ChatContextProvider>
  )
}
