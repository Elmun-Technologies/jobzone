import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/shared/widgets/jz_map/jz_map_types.dart';
import 'package:latlong2/latlong.dart';

JzMapMarker _pin(String id, num weight, {bool selected = false}) => JzMapMarker(
  id: id,
  point: const LatLng(41.3, 69.2),
  label: id,
  weight: weight,
  selected: selected,
);

void main() {
  test('a fold is led by its best-paid pin', () {
    expect(foldLeader([_pin('a', 3), _pin('b', 9), _pin('c', 5)]).id, 'b');
  });

  test('the selected pin leads its fold whatever it pays', () {
    expect(foldLeader([_pin('a', 3, selected: true), _pin('b', 9)]).id, 'a');
  });

  test('ties keep the first pin', () {
    expect(foldLeader([_pin('a', 0), _pin('b', 0)]).id, 'a');
  });
}
