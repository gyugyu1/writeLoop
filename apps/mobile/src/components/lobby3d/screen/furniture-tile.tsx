import { Image, Pressable, Text, View } from "react-native";
import { catalogItem, useItemCatalog } from "@/lib/item-catalog-store";
import { useItemFiles } from "@/lib/item-files";
import { furnitureType } from "@/lib/lobby3d/furniture-catalog";
import { furnitureIcon } from "@/lib/lobby3d/furniture-icons";
import { styles } from "./styles";

/** 꾸미기 보관함 줄의 가구 한 칸: 가구 모양 그림(없으면 이름 첫 글자)과 이름. 보관함은 가구 하나마다 한 칸이다. */
export function FurnitureTile({ type, label, onPress }: { type: string; label?: string; onPress: () => void }) {
  // 이름은 아이템 목록의 name(목록이 바뀌면 다시 그린다). 목록에 없으면 앱 가구 목록의 이름
  useItemCatalog();
  // 아이콘을 받으면 다시 그린다(받기 전에는 이름 첫 글자 칸)
  useItemFiles();
  const name = catalogItem(type)?.name ?? furnitureType(type).name;
  const icon = furnitureIcon(type);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? name} style={styles.tile} onPress={onPress}>
      <View style={styles.tileBox}>
        {icon ? <Image source={icon} style={styles.tileImage} resizeMode="contain" /> : <Text style={styles.tileInitial}>{name.slice(0, 1)}</Text>}
      </View>
      <Text style={styles.tileName} numberOfLines={1}>
        {name}
      </Text>
    </Pressable>
  );
}
