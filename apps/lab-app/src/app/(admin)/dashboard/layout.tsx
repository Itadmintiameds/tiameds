"use client";
import { getUsersLab } from "@/../services/labServices";
import { useLabs } from '@/context/LabContext';
import { useRouter } from "next/navigation";
import React, { Suspense, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { useAuth } from "@/hooks/useAuth";
import SideBar from "../component/LayoutComponent/SideBar";
import TopNav from "../component/LayoutComponent/TopNav";
import CatalogChangeReviewModal from "../component/LayoutComponent/CatalogChangeReviewModal";
import ApprovalReviewModal from "../component/LayoutComponent/ApprovalReviewModal";
import ChangeAlertModal from "../component/LayoutComponent/ChangeAlertModal";
import VisitCancelledModal from "../component/LayoutComponent/VisitCancelledModal";
import { isCatalogRequestType } from "../../../../services/notificationServices";
import { useNotificationCenter } from "../component/LayoutComponent/useNotificationCenter";
import type { AppNotification } from "../component/LayoutComponent/notificationTypes";
import { NOTIFICATION_HISTORY_ROLES } from "../component/LayoutComponent/notificationTypes";
import { NotificationProvider } from "../component/LayoutComponent/NotificationContext";

interface LayoutProps {
  children: React.ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
  const [isOpen, setIsOpen] = useState(true);
  const [isHydrated, setIsHydrated] = useState(false);
  const { user } = useAuth();
  const { labs, setLabs, currentLab, setCurrentLab, refreshlab } = useLabs();
  const router = useRouter();
  // Notifications / approval requests of the current lab (backend: /notifications/lab/{labId}).
  const { notifications, items, isReviewer, isSuperAdmin, canReview, refresh, markSeen, markAllRead } = useNotificationCenter(
    user ?? null,
    currentLab?.id
  );
  const [reviewRequestId, setReviewRequestId] = useState<number | null>(null);
  const [alertId, setAlertId] = useState<number | null>(null);
  const reviewItem = reviewRequestId !== null ? items.find((i) => i.id === reviewRequestId) : undefined;
  const openAlert = alertId !== null ? items.find((i) => i.id === alertId) : undefined;

  const handleNotificationClick = (n: AppNotification) => {
    if (n.alertId !== undefined) {
      // Information-only alert (visit cancelled): open details; the admin acknowledges from there.
      setAlertId(n.alertId);
      return;
    }
    if (n.requestId === undefined) return;
    markSeen([n.requestId]);
    setReviewRequestId(n.requestId);
  };

  // Read notifications live on the User Profile page; the bell only lists unread ones for roles that have it.
  const hasProfilePage = (user?.roles ?? []).some((r: string) => NOTIFICATION_HISTORY_ROLES.includes(r.toUpperCase()));
  const bellNotifications = hasProfilePage ? notifications.filter((n) => !n.read) : notifications;

  // Keyboard shortcut handler for sidebar toggle (Ctrl + B)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Check if Ctrl + B is pressed
      if (event.ctrlKey && event.key === 'b') {
        event.preventDefault(); // Prevent default browser behavior
        setIsOpen(prev => !prev);
      }
    };

    // Add event listener
    window.addEventListener('keydown', handleKeyDown);

    // Cleanup event listener
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    setIsHydrated(true);
    // The sidebar is an overlay drawer on phones/tablets, so start it collapsed there
    // and open on desktop. Runs once on mount (client only), after which the user drives it.
    if (typeof window !== "undefined") {
      setIsOpen(window.innerWidth >= 1024);
    }
  }, []);

  useEffect(() => {
    const fetchLabs = async () => {
      try {
        const data = await getUsersLab();
        setLabs(data);

        setCurrentLab((previousLab) => {
          if (data.length === 0) {
            return null;
          }

          if (!previousLab) {
            return data[0];
          }

          const matchingLab = data.find((lab) => lab.id === previousLab.id);
          return matchingLab ?? data[0];
        });
      } catch (error) {
        toast.error("Failed to fetch labs", { position: "top-right", autoClose: 2000 });
      }
    };

    fetchLabs();

    
  }, [setLabs, setCurrentLab, refreshlab]);

  const handleChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedLabName = event.target.value;
    const selectedLabIndex = labs.findIndex((lab) => lab.name === selectedLabName);
    if (selectedLabIndex !== -1) {
      const selectedLab = labs[selectedLabIndex];
      alert("Are you sure you want to switch to " + selectedLab.name);
      setCurrentLab(selectedLab);
      toast.success(`Switched to ${selectedLab.name}`, { position: "top-right", autoClose: 2000 });
    }
  };
  if (labs == null) {
    router.push('/create-lab');
  }

  return (
    <div className="flex h-screen overflow-hidden bg-secondary-50"> {/* Added overflow-hidden to prevent scrolling */}
      <Suspense fallback={null}>
        <SideBar isOpen={isOpen} setIsOpen={setIsOpen} />
      </Suspense>

      {/* Mobile backdrop: dims the page behind the drawer and closes it on tap. Desktop
          keeps the sidebar in-flow, so this is hidden there. */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      <main className={`flex-1 overflow-hidden transition-all duration-300 ml-0 ${isOpen ? "lg:ml-64" : "lg:ml-24"}`}> {/* Added overflow-hidden */}
        {/* Top Navigation Bar */}
        {isHydrated && user && (
          <TopNav
            user={user}
            labs={labs}
            currentLab={currentLab}
            handleChange={handleChange}
            onMenuToggle={() => setIsOpen(!isOpen)}
            notifications={bellNotifications}
            onNotificationClick={handleNotificationClick}
            onMarkAllNotificationsRead={isReviewer || isSuperAdmin ? undefined : markAllRead}
            onNotificationsOpen={refresh}
          />
        )}

        {reviewRequestId !== null && reviewItem && isCatalogRequestType(reviewItem.type) && (
          <CatalogChangeReviewModal
            key={reviewRequestId}
            labId={reviewItem.labId}
            labName={labs?.find((l: { id: number; name: string }) => l.id === reviewItem.labId)?.name}
            requestId={reviewRequestId}
            asSuperAdmin={reviewItem.targetRole === "SUPERADMIN" && isSuperAdmin}
            canDecide={canReview(reviewItem)}
            onDecided={refresh}
            onClose={() => setReviewRequestId(null)}
          />
        )}
        {reviewRequestId !== null && currentLab?.id && !(reviewItem && isCatalogRequestType(reviewItem.type)) && (
          <ApprovalReviewModal
            key={reviewRequestId}
            labId={currentLab.id}
            requestId={reviewRequestId}
            isReviewer={isReviewer}
            onDecided={refresh}
            onClose={() => setReviewRequestId(null)}
          />
        )}

        {openAlert && openAlert.type === "VISIT_CANCELLED" && currentLab?.id && (
          <VisitCancelledModal
            key={openAlert.id}
            labId={currentLab.id}
            alert={openAlert}
            onAcknowledged={refresh}
            onClose={() => setAlertId(null)}
          />
        )}
        {openAlert && openAlert.type !== "VISIT_CANCELLED" && (
          <ChangeAlertModal
            key={openAlert.id}
            alert={openAlert}
            labName={labs?.find((l: { id: number; name: string }) => l.id === openAlert.labId)?.name}
            isSuperAdmin={isSuperAdmin}
            onAcknowledged={refresh}
            onClose={() => setAlertId(null)}
          />
        )}

        <div className="overflow-y-auto overflow-x-hidden" style={{ maxHeight: "calc(100vh - 64px)" }}> {/* Added overflow-x-hidden */}
          <div className="relative isolate bg-info-50 h-full"> {/* Changed h-screen to h-full */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 -top-40 -z-10 transform-gpu overflow-hidden blur-3xl sm:-top-80 animate-gradient-flow"
            >
              <div
                style={{
                  clipPath:
                    'polygon(74.1% 44.1%, 100% 61.6%, 97.5% 26.9%, 85.5% 0.1%, 80.7% 2%, 72.5% 32.5%, 60.2% 62.4%, 52.4% 68.1%, 47.5% 58.3%, 45.2% 34.5%, 27.5% 76.7%, 0.1% 64.9%, 17.9% 100%, 27.6% 76.8%, 76.1% 97.7%, 74.1% 44.1%)',
                }}
                className="relative left-[calc(50%-11rem)] aspect-[1155/678] w-[36.125rem] -translate-x-1/2 rotate-[30deg] bg-gradient-to-tr from-[#ff80b5] to-[#9089fc] opacity-30 sm:left-[calc(50%-30rem)] sm:w-[72.1875rem]"
              />
            </div>
            <div className="relative z-10 mx-auto max-w-full"> {/* Added max-w-full */}
              <NotificationProvider value={{ notifications, onSelect: handleNotificationClick }}>
                {children}
              </NotificationProvider>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Layout;














// code by abhishek .............do not change.......................

// "use client";
// import { getUsersLab } from "@/../services/labServices";
// import { useLabs } from '@/context/LabContext';
// import { useRouter } from "next/navigation";
// import React, { useEffect, useState } from "react";
// import { toast } from "react-toastify";
// import { useAuth } from "@/hooks/useAuth";
// import SideBar from "../component/LayoutComponent/SideBar";
// import TopNav from "../component/LayoutComponent/TopNav";

// interface LayoutProps {
//   children: React.ReactNode;
// }

// const Layout = ({ children }: LayoutProps) => {
//   const [isOpen, setIsOpen] = useState(true);
//   const [isHydrated, setIsHydrated] = useState(false);
//   const { user } = useAuth();
//   const { labs, setLabs, currentLab, setCurrentLab, refreshlab } = useLabs();
//   const router = useRouter();

//   // Keyboard shortcut handler for sidebar toggle (Ctrl + B)
//   useEffect(() => {
//     const handleKeyDown = (event: KeyboardEvent) => {
//       // Check if Ctrl + B is pressed
//       if (event.ctrlKey && event.key === 'b') {
//         event.preventDefault(); // Prevent default browser behavior
//         setIsOpen(prev => !prev);
//       }
//     };

//     // Add event listener
//     window.addEventListener('keydown', handleKeyDown);

//     // Cleanup event listener
//     return () => {
//       window.removeEventListener('keydown', handleKeyDown);
//     };
//   }, []);

//   useEffect(() => {
//     setIsHydrated(true);
//   }, []);

//   useEffect(() => {
//     const fetchLabs = async () => {
//       try {
//         const data = await getUsersLab();
//         setLabs(data);

//         setCurrentLab((previousLab) => {
//           if (data.length === 0) {
//             return null;
//           }

//           if (!previousLab) {
//             return data[0];
//           }

//           const matchingLab = data.find((lab) => lab.id === previousLab.id);
//           return matchingLab ?? data[0];
//         });
//       } catch (error) {
//         toast.error("Failed to fetch labs", { position: "top-right", autoClose: 2000 });
//       }
//     };

//     fetchLabs();

    
//   }, [setLabs, setCurrentLab, refreshlab]);

//   const handleChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
//     const selectedLabName = event.target.value;
//     const selectedLabIndex = labs.findIndex((lab) => lab.name === selectedLabName);
//     if (selectedLabIndex !== -1) {
//       const selectedLab = labs[selectedLabIndex];
//       alert("Are you sure you want to switch to " + selectedLab.name);
//       setCurrentLab(selectedLab);
//       toast.success(`Switched to ${selectedLab.name}`, { position: "top-right", autoClose: 2000 });
//     }
//   };
//   if (labs == null) {
//     router.push('/create-lab');
//   }

//   return (
//     <div className="flex h-screen overflow-hidden bg-info-50"> {/* Added overflow-hidden to prevent scrolling */}
//       <SideBar isOpen={isOpen} setIsOpen={setIsOpen} />

//       <main className={`flex-1 ml-20 transition-all duration-400 ${isOpen ? "ml-64" : "ml-20"} overflow-hidden`}> {/* Added overflow-hidden */}
//         {/* Top Navigation Bar */}
//         {isHydrated && user && (
//           <TopNav
//             user={user}
//             labs={labs}
//             currentLab={currentLab}
//             handleChange={handleChange}
//           />
//         )}

//         <div className="overflow-y-auto overflow-x-hidden" style={{ maxHeight: "calc(100vh - 64px)" }}> {/* Added overflow-x-hidden */}
//           <div className="relative isolate bg-info-50 h-full"> {/* Changed h-screen to h-full */}
//             <div
//               aria-hidden="true"
//               className="absolute inset-x-0 -top-40 -z-10 transform-gpu overflow-hidden blur-3xl sm:-top-80 animate-gradient-flow"
//             >
//               <div
//                 style={{
//                   clipPath:
//                     'polygon(74.1% 44.1%, 100% 61.6%, 97.5% 26.9%, 85.5% 0.1%, 80.7% 2%, 72.5% 32.5%, 60.2% 62.4%, 52.4% 68.1%, 47.5% 58.3%, 45.2% 34.5%, 27.5% 76.7%, 0.1% 64.9%, 17.9% 100%, 27.6% 76.8%, 76.1% 97.7%, 74.1% 44.1%)',
//                 }}
//                 className="relative left-[calc(50%-11rem)] aspect-[1155/678] w-[36.125rem] -translate-x-1/2 rotate-[30deg] bg-gradient-to-tr from-[#ff80b5] to-[#9089fc] opacity-30 sm:left-[calc(50%-30rem)] sm:w-[72.1875rem]"
//               />
//             </div>
//             <div className="relative z-10 mx-auto max-w-full"> {/* Added max-w-full */}
//               {children}
//             </div>
//           </div>
//         </div>
//       </main>
//     </div>
//   );
// };

// export default Layout;