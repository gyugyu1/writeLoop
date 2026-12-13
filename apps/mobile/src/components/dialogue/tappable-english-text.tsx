import { useMemo } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";
import { colors } from "@/theme/loop-card";

export type EnglishToken = { text: string; tappable: boolean };

// 낱말은 글자·숫자가 이어진 것이고, 아포스트로피(I'd, don't)와 하이픈(low-key)은 낱말 안쪽에 있을 때만 붙인다
const WORD = /([A-Za-z0-9À-ɏ]+(?:['’-][A-Za-z0-9À-ɏ]+)*)/;
const HAS_LETTER = /[A-Za-z]/;

/** 영어 문장을 누를 수 있는 단어(영문자가 든 두 글자 이상)와 나머지(한 글자·숫자·문장부호·공백)로 나눈다. 이으면 원문이다 */
export function tokenizeEnglish(text: string): EnglishToken[] {
  const tokens: EnglishToken[] = [];
  // split의 캡처 그룹: 홀수 자리가 낱말이다
  text.split(WORD).forEach((part, index) => {
    if (!part) return;
    const tappable = index % 2 === 1 && part.length >= 2 && HAS_LETTER.test(part);
    const last = tokens[tokens.length - 1];
    if (!tappable && last && !last.tappable) last.text += part;
    else tokens.push({ text: part, tappable });
  });
  return tokens;
}

type Props = {
  text: string;
  onWordPress: (word: string) => void;
  /** 풀이를 연 단어(대소문자 구분 없이 하이라이트) */
  selectedWord?: string | null;
  style?: StyleProp<TextStyle>;
  testID?: string;
};

/**
 * 단어를 눌러 뜻을 보는 영어 문장. 단어는 바깥 <Text> 안의 <Text>라 줄바꿈·행간·글꼴이 일반 문장과 같고,
 * 단어가 아닌 곳을 누르면 바깥의 누름(다음 대사)이 받는다.
 */
export function TappableEnglishText({ text, onWordPress, selectedWord, style, testID }: Props) {
  const tokens = useMemo(() => tokenizeEnglish(text), [text]);
  const selected = selectedWord?.toLowerCase();
  return (
    <Text testID={testID} accessibilityLabel={text} style={[styles.base, style]}>
      {tokens.map((token, index) => token.tappable ? (
        <Text key={index} suppressHighlighting onPress={() => onWordPress(token.text)}
          style={token.text.toLowerCase() === selected ? styles.selected : undefined}>
          {token.text}
        </Text>
      ) : token.text)}
    </Text>
  );
}

const styles = StyleSheet.create({
  // 부르는 쪽 style이 글꼴을 주지 않아도 앱 글꼴을 쓴다
  base: { fontFamily: fontFamilyFor("500") },
  selected: { backgroundColor: colors.highlight }
});
