import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

type PopupState = Record<string, unknown> & { mobilePopup?: string };

export function usePopupHistory(
  open: boolean,
  popupId: string,
  onClose: () => void,
) {
  const location = useLocation();
  const navigate = useNavigate();
  const pushed = useRef(false);
  const closeRequested = useRef(false);
  const state = (location.state ?? {}) as PopupState;
  const currentPath = `${location.pathname}${location.search}${location.hash}`;

  if (open && !pushed.current && state.mobilePopup !== popupId) {
    closeRequested.current = false;
  }

  useEffect(() => {
    if (!open) {
      pushed.current = false;
      if (state.mobilePopup === popupId) {
        const nextState = { ...state };
        delete nextState.mobilePopup;
        void navigate(currentPath, { replace: true, state: nextState });
      }
      return;
    }
    if (pushed.current && state.mobilePopup !== popupId) {
      pushed.current = false;
      onClose();
      return;
    }
    if (state.mobilePopup !== popupId) {
      pushed.current = true;
      void navigate(currentPath, {
        state: { ...state, mobilePopup: popupId },
      });
    }
  }, [currentPath, navigate, onClose, open, popupId, state.mobilePopup]);

  return () => {
    if (closeRequested.current) return;
    closeRequested.current = true;
    if (pushed.current && state.mobilePopup === popupId) void navigate(-1);
    else onClose();
  };
}
