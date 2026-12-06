/// For display where a long salary may have to wrap: the spaces inside a
/// number ("7 000 000") and the one before its currency ("000 so'm") become
/// no-break spaces, so a narrow card breaks the line only between the two
/// ends of a range — never in the middle of a figure. The web twin is
/// `keepFiguresTogether` in webapp/src/lib/format.ts.
String keepFiguresTogether(String text) => text
    .replaceAllMapped(RegExp(r'(\d) (?=\d)'), (m) => '${m[1]} ')
    .replaceAllMapped(RegExp(r'(\d) (?=[^\d\s\-–/])'), (m) => '${m[1]} ');
