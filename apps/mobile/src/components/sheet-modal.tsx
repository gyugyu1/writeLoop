import { Modal, type ModalProps } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

/** 시트는 별도 네이티브 창에 뜬다. 시트 안에서는 그 창과 시스템 바가 실제 겹치는 만큼만 비운다. */
export default function SheetModal({ children, ...props }: ModalProps) {
  return (
    <Modal {...props}>
      <SafeAreaProvider>{children}</SafeAreaProvider>
    </Modal>
  );
}
