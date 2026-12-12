import { useCallback, useLayoutEffect, useRef } from 'react';
import { syncNativeDialog } from './syncNativeDialog';

/** Open a conditionally rendered dialog in the browser's modal top layer. */
export function useNativeDialog(isOpen, requestClose) {
  const dialogRef = useRef(null);
  const closeHandler = useRef(requestClose);

  useLayoutEffect(() => { closeHandler.current = requestClose; }, [requestClose]);

  useLayoutEffect(() => {
    syncNativeDialog(dialogRef.current, isOpen);
  }, [isOpen]);

  const handleCancel = useCallback((event) => {
    event.preventDefault();
    closeHandler.current?.();
  }, []);

  return { ref: dialogRef, onCancel: handleCancel };
}
