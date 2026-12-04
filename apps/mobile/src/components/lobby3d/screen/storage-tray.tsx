import { Pressable, ScrollView, Text, View } from "react-native";
import { type StoredItem } from "@/lib/lobby3d/lobby-layout";
import { type EditView } from "./types";
import { styles } from "./styles";
import { FurnitureTile } from "./furniture-tile";
import { STORAGE_EMPTY } from "./constants";

interface StorageTrayProps {
  storageTitle: string;
  editView: EditView | null;
  saving: boolean;
  bottomInset: number;
  rotateEdit: () => void;
  storeEdit: () => void;
  takeOutEdit: (item: StoredItem) => void;
}

/** 꾸미기 보관함 줄: 꾸미기 동안 화면 맨 아래에 늘 보인다. */
export function StorageTray({ storageTitle, editView, saving, bottomInset, rotateEdit, storeEdit, takeOutEdit }: StorageTrayProps) {
  return (
          <View accessibilityLabel="보관함" style={[styles.storageTray, { paddingBottom: bottomInset + 12 }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.storageTitle}>{storageTitle}</Text>
              {/* 돌리기·치우기는 줄 머리 오른쪽에 둔다. 가구를 골랐을 때만 보이고, 아니면 자리만 비워 둔다(머리의 다른 것이 움직이지 않게) */}
              <View style={styles.headerLeft}>
                {editView?.handle ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="돌리기"
                    accessibilityState={{ disabled: saving }}
                    disabled={saving}
                    style={[styles.trayAction, saving && styles.editButtonBusy]}
                    onPress={rotateEdit}
                  >
                    <Text style={styles.rotateText}>↻</Text>
                  </Pressable>
                ) : (
                  <View style={styles.trayActionSlot} />
                )}
                {editView?.storable ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="치우기"
                    accessibilityState={{ disabled: saving }}
                    disabled={saving}
                    style={[styles.trayAction, saving && styles.editButtonBusy]}
                    onPress={storeEdit}
                  >
                    <Text style={styles.storeText}>📦</Text>
                  </Pressable>
                ) : (
                  <View style={styles.trayActionSlot} />
                )}
              </View>
            </View>
            {editView && editView.stored.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storageList}>
                {editView.stored.map((item) => (
                  <FurnitureTile key={item.id} type={item.type} onPress={() => takeOutEdit(item)} />
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.storageEmpty}>{STORAGE_EMPTY}</Text>
            )}
          </View>
  );
}
