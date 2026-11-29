// 앱 글꼴 WriteLoop Sans의 라이선스 원문. assets/fonts/OFL-WriteLoopSans.txt와 글자 하나까지 같아야 한다
// (tests/lib/open-source-notices.test.ts가 견준다). 앱 번들은 .txt를 글로 읽지 못해 여기에 옮겨 둔다.
// SIL OFL 1.1 2조: 글꼴을 함께 배포할 때 저작권 표시와 라이선스 전문을 함께 둔다.
export const WRITELOOP_SANS_LICENSE_TEXT = `WriteLoop Sans
==============

WriteLoop Sans is a Modified Version of Pretendard 1.3.9
(https://github.com/orioncactus/pretendard), Copyright (c) 2021, Kil Hyung-jin,
with Reserved Font Name Pretendard. It is distributed under the same
SIL Open Font License, Version 1.1 (full text below).

Modifications made by WriteLoop (scripts/fonts/build-writeloop-sans.py):
- Kept three weights: Medium, Bold, ExtraBold.
- Subset to KS X 1001 Hangul syllables (2,350), Hangul Compatibility Jamo,
  Basic Latin, Latin-1 Supplement, common punctuation and arrows, and the
  characters used in the WriteLoop mobile app's UI text.
- Kept only the default OpenType layout features; removed hinting.
- Renamed the font family to "WriteLoop Sans" (PostScript names
  WriteLoopSans-<Weight>) as the Reserved Font Name may not be used for a
  Modified Version. Copyright, trademark, designer and license records in the
  font files are kept unchanged.

As recorded in the font metadata, Pretendard's base glyphs come from Inter by
Rasmus Andersson and its Hangul glyphs from Noto Sans CJK (Source Han Sans);
both are also licensed under the SIL Open Font License, Version 1.1.

-----------------------------------------------------------
Original license text of Pretendard 1.3.9 (LICENSE.txt)
-----------------------------------------------------------

Copyright (c) 2021, Kil Hyung-jin (https://github.com/orioncactus/pretendard),
with Reserved Font Name Pretendard.

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
`;

/** 줄을 맞춰 끊어 쓴 라이선스 글을 폰 폭에 맞게 문단으로 다시 잇는다. 구분선은 빼고, 제목(대문자 줄)·목록 항목(- , 1))은 따로 둔다 */
export function licenseParagraphs(text: string): string[] {
  const paragraphs: string[] = [];
  for (const block of text.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    let current: string | null = null;
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      if (!line || /^[-=]{5,}$/.test(line)) {
        continue;
      }
      const startsItem = /^(- |\d\) )/.test(line);
      const heading = /^[A-Z][A-Z &]+$/.test(line);
      if (current === null || startsItem || heading) {
        if (current !== null) paragraphs.push(current);
        current = line;
      } else {
        current = `${current} ${line}`;
      }
      if (heading) {
        paragraphs.push(current);
        current = null;
      }
    }
    if (current !== null) paragraphs.push(current);
  }
  return paragraphs;
}
