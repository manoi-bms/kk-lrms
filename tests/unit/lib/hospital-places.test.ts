import { describe, expect, it } from 'vitest';
import { placeHospitals, resolveHospitalCoord } from '@/lib/hospital-places';
import { HOSPITAL_COORDS } from '@/data/kk-hospital-coords';
import { makeHospital } from '../../helpers/dashboard-fixtures';

const centroids = { '4007': { lat: 16.1, lon: 102.1 } };

describe('where a hospital stands on the map', () => {
  it('uses the position the operator entered before any other', () => {
    const h = makeHospital({ hcode: '10670', lat: 1, lon: 2, districtCode: '4007' });
    expect(resolveHospitalCoord(h, centroids)).toEqual({ lat: 1, lon: 2 });
  });

  it('then the known position of the hospital, then the middle of its district', () => {
    const { lat, lon } = HOSPITAL_COORDS['10670'];
    expect(resolveHospitalCoord(makeHospital({ hcode: '10670' }), centroids)).toEqual({ lat, lon });
    expect(resolveHospitalCoord(makeHospital({ hcode: '77777', districtCode: '4007' }), centroids)).toEqual(
      centroids['4007'],
    );
  });

  it('names the hospitals it cannot place instead of putting them somewhere wrong', () => {
    const { placed, missing } = placeHospitals(
      [makeHospital({ hcode: '10670' }), makeHospital({ hcode: '77777', name: 'รพ.ไม่ทราบที่' })],
      centroids,
    );
    expect(placed.map((p) => p.hospital.hcode)).toEqual(['10670']);
    expect(missing.map((h) => h.name)).toEqual(['รพ.ไม่ทราบที่']);
  });

  it('leaves out the test hospitals, which are not places', () => {
    const { placed, missing } = placeHospitals([makeHospital({ hcode: '99999' })], centroids);
    expect([...placed, ...missing]).toEqual([]);
  });
});
